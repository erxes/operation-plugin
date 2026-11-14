import { IconPlus, IconTrash } from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Button, ColorPicker, Input, useConfirm } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StatusIcon } from '../components/icons.tsx';
import { useMe } from '../lib/me.ts';
import { useMutationHandlers } from '../lib/mutations.ts';
import { type Status, STATUS_TYPE_LABELS, STATUS_TYPE_ORDER } from '../lib/types.ts';
import { orpc } from '../orpc.ts';

/** The API takes `#RRGGBB`. */
const COLORS: Record<string, string> = {
  gray: '#8B8D98',
  slate: '#64748B',
  blue: '#2563EB',
  violet: '#7C3AED',
  amber: '#F59E0B',
  green: '#16A34A',
  red: '#DC2626',
  pink: '#DB2777',
};

const StatusRow = ({ status, canManage }: { status: Status; canManage: boolean }) => {
  const { t } = useTranslation('operation');
  const { confirm } = useConfirm();
  const [name, setName] = useState(status.name);
  const keys = [orpc.statuses.key()];
  const update = useMutation(orpc.statuses.update.mutationOptions(useMutationHandlers(keys)));
  const remove = useMutation(orpc.statuses.remove.mutationOptions(useMutationHandlers(keys)));

  return (
    <li className="flex items-center gap-2 px-3 py-1.5">
      <StatusIcon type={status.type} color={status.color} />
      <ColorPicker
        aria-label={t('status-color', 'Colour of {{name}}', { name: status.name })}
        colors={COLORS}
        value={status.color}
        disabled={!canManage}
        onValueChange={(color) => update.mutate({ id: status.id, color })}
        className="size-7"
      />
      <Input
        aria-label={t('status-name', 'Status name')}
        className="h-8 flex-1"
        maxLength={100}
        disabled={!canManage}
        value={name}
        onChange={(event) => setName(event.target.value)}
        onBlur={() => {
          if (!name.trim()) setName(status.name);
          else if (name.trim() !== status.name) update.mutate({ id: status.id, name: name.trim() });
        }}
      />
      {canManage && (
        <Button
          variant="ghost"
          size="icon"
          className="size-8"
          aria-label={t('delete-status', 'Delete {{name}}', { name: status.name })}
          onClick={() =>
            void confirm({
              message: t(
                'delete-status-confirm',
                'Delete {{name}}? A status with tasks cannot be deleted.',
                {
                  name: status.name,
                },
              ),
            }).then(() => remove.mutate({ id: status.id }))
          }
        >
          <IconTrash className="size-4" />
        </Button>
      )}
    </li>
  );
};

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
      className="flex items-center gap-2 px-3 py-1.5"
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

/** A team's statuses by type. Tasks keep the type when a status is renamed. */
export const StatusesSection = ({ teamId }: { teamId: string }) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const statuses = useQuery(orpc.statuses.list.queryOptions({ input: { teamId } }));
  const canManage = me.can('status.manage');

  return (
    <div className="flex flex-col gap-4">
      {STATUS_TYPE_ORDER.map((type) => {
        const [key, english] = STATUS_TYPE_LABELS[type] ?? ['', ''];

        const ofType = (statuses.data ?? [])
          .filter((status) => status.type === type)
          .toSorted((a, b) => a.order - b.order);

        return (
          <section key={type} aria-label={t(key, english)} className="rounded-lg border">
            <h2 className="border-b bg-muted px-3 py-2 text-xs font-medium">{t(key, english)}</h2>
            <ul className="divide-y">
              {ofType.map((status) => (
                <StatusRow key={status.id} status={status} canManage={canManage} />
              ))}
            </ul>
            {canManage && <AddStatus teamId={teamId} type={type} />}
          </section>
        );
      })}
    </div>
  );
};
