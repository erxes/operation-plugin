import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { IconPlus } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Form, Input, Skeleton, useSortAccessibility } from 'erxes-ui';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ErrorState } from '~/components/States.tsx';
import { useMe } from '~/lib/me.ts';
import { useMutationHandlers } from '~/lib/mutations.ts';
import { type Status, STATUS_TYPE_LABELS, STATUS_TYPE_ORDER } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { COLORS, StatusRow } from './StatusRow.tsx';

const AddStatus = ({ teamId, type }: { teamId: string; type: number }) => {
  const { t } = useTranslation('operation');
  const [name, setName] = useState('');

  const create = useMutation(
    orpc.statuses.create.mutationOptions(
      useMutationHandlers([orpc.statuses.key()], () => setName('')),
    ),
  );

  return (
    <form
      className="flex items-center gap-2 border-t px-3 py-1.5"
      onSubmit={(event) => {
        event.preventDefault();

        if (name.trim()) {
          create.mutate({ teamId, type, name: name.trim(), color: COLORS.slate ?? '#64748B' });
        }
      }}
    >
      <IconPlus className="size-4 text-muted-foreground" aria-hidden />
      <Input
        aria-label={t('new-status', 'New status')}
        placeholder={t('new-status', 'New status')}
        className="h-8 flex-1"
        maxLength={100}
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      {name.trim() && (
        <Button type="submit" size="sm" disabled={create.isPending}>
          {t('add', 'Add')}
        </Button>
      )}
    </form>
  );
};

/**
 * One type's statuses in their order. Dragging (or Space then the arrows)
 * reorders them at once; the API then saves the order.
 */
const StatusGroup = ({
  teamId,
  type,
  statuses,
  canManage,
}: {
  teamId: string;
  type: number;
  statuses: Status[];
  canManage: boolean;
}) => {
  const { t } = useTranslation('operation');
  const client = useQueryClient();
  const [key, english] = STATUS_TYPE_LABELS[type] ?? ['', ''];
  const ids = statuses.map((status) => status.id);
  const listKey = orpc.statuses.list.queryKey({ input: { teamId } });

  const reorder = useMutation(
    orpc.statuses.reorder.mutationOptions(useMutationHandlers([orpc.statuses.key()])),
  );

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  // dnd-kit numbers its screen-reader text from 0 in each copy of it: web's lists share that id.
  const dndId = useId();

  const accessibility = useSortAccessibility(
    (id) => statuses.find((status) => status.id === id)?.name ?? '',
  );

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;

    const next = arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id)));
    const position = new Map(next.map((id, index) => [id, index]));

    client.setQueryData(listKey, (data) =>
      data?.map((status) =>
        status.type === type
          ? { ...status, order: position.get(status.id) ?? status.order }
          : status,
      ),
    );
    reorder.mutate({ teamId, type, ids: next });
  };

  return (
    <Form.Section title={t(key, english)}>
      <div className="overflow-hidden rounded-lg border">
        {statuses.length === 0 && (
          <p className="px-3 py-2 text-xs text-muted-foreground">
            {t('no-statuses-of-type', 'No statuses of this type.')}
          </p>
        )}
        <DndContext
          id={dndId}
          sensors={sensors}
          accessibility={accessibility}
          collisionDetection={closestCenter}
          onDragEnd={onDragEnd}
        >
          <SortableContext items={ids} strategy={verticalListSortingStrategy}>
            <ul className="divide-y">
              {statuses.map((status) => (
                <StatusRow
                  key={status.id}
                  status={status}
                  canManage={canManage}
                  removable={statuses.length > 1}
                />
              ))}
            </ul>
          </SortableContext>
        </DndContext>
        {canManage && <AddStatus teamId={teamId} type={type} />}
      </div>
    </Form.Section>
  );
};

/** A team's statuses by type. Tasks keep the type when a status is renamed. */
export const StatusesSection = ({ teamId }: { teamId: string }) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const statuses = useQuery(orpc.statuses.list.queryOptions({ input: { teamId } }));
  const canManage = me.can('status.manage');

  if (statuses.error) {
    return <ErrorState error={statuses.error} retry={() => void statuses.refetch()} />;
  }

  if (!statuses.data) {
    return (
      <div className="flex flex-col gap-4" aria-busy>
        {STATUS_TYPE_ORDER.map((type) => (
          <Skeleton key={type} className="h-24 w-full" />
        ))}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {canManage && (
        <p className="text-sm text-muted-foreground">
          {t(
            'statuses-hint',
            'Drag a status to reorder it within its type. Task lists and pickers follow this order. Each type keeps at least one status.',
          )}
        </p>
      )}
      {STATUS_TYPE_ORDER.map((type) => (
        <StatusGroup
          key={type}
          teamId={teamId}
          type={type}
          canManage={canManage}
          statuses={(statuses.data ?? [])
            .filter((status) => status.type === type)
            .toSorted((a, b) => a.order - b.order)}
        />
      ))}
    </div>
  );
};
