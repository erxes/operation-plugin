import { useSortable } from '@dnd-kit/sortable';
import { IconTrash } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import {
  Button,
  cn,
  ColorPicker,
  DragHandle,
  Input,
  useConfirm,
  useSortRoleDescription,
} from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StatusIcon } from '~/components/icons.tsx';
import { useMutationHandlers } from '~/lib/mutations.ts';
import type { Status } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';

/** The API takes `#RRGGBB`. */
export const COLORS: Record<string, string> = {
  gray: '#8B8D98',
  slate: '#64748B',
  blue: '#2563EB',
  violet: '#7C3AED',
  amber: '#F59E0B',
  green: '#16A34A',
  red: '#DC2626',
  pink: '#DB2777',
};

/** A text field that saves on blur when it changed; blank puts the saved text back if required. */
const BlurField = ({
  label,
  value,
  placeholder,
  required,
  disabled,
  className,
  onSave,
}: {
  label: string;
  value: string;
  placeholder?: string;
  required?: boolean;
  disabled: boolean;
  className: string;
  onSave: (value: string) => void;
}) => {
  const [draft, setDraft] = useState(value);

  const save = () => {
    const next = draft.trim();

    if (required && !next) setDraft(value);
    else if (next !== value) onSave(next);
  };

  return (
    <Input
      aria-label={label}
      placeholder={placeholder}
      className={className}
      maxLength={required ? 100 : 1000}
      disabled={disabled}
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={save}
      onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
    />
  );
};

/** A vertical sortable row: the row's ref and position, the handle's ref and listeners. */
const useSortableRow = (id: string, disabled: boolean) => {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, isDragging } =
    useSortable({ id, disabled, attributes: { roleDescription: useSortRoleDescription() } });

  // Read by web's `translate-y-(--indicator-top)`; the list only moves rows up and down.
  const cssVariables: Record<`--${string}`, string> = {
    '--indicator-top': `${transform?.y ?? 0}px`,
  };

  return {
    row: {
      ref: setNodeRef,
      style: cssVariables,
      className: cn(
        'flex translate-y-(--indicator-top) items-start gap-2 bg-background px-3 py-2',
        isDragging ? 'relative z-10 shadow-md' : 'transition-transform',
      ),
    },
    handle: { ref: setActivatorNodeRef, ...attributes, ...listeners },
  };
};

const RemoveStatus = ({ status }: { status: Status }) => {
  const { t } = useTranslation('operation');
  const { confirm } = useConfirm();

  const remove = useMutation(
    orpc.statuses.remove.mutationOptions(useMutationHandlers([orpc.statuses.key()])),
  );

  return (
    <Button
      variant="ghost"
      size="icon"
      className="size-8 shrink-0"
      aria-label={t('delete-status', 'Delete {{name}}', { name: status.name })}
      onClick={() =>
        void confirm({
          message: t(
            'delete-status-confirm',
            'Delete {{name}}? A status with tasks cannot be deleted.',
            { name: status.name },
          ),
        }).then(() => remove.mutate({ id: status.id }))
      }
    >
      <IconTrash className="size-4" />
    </Button>
  );
};

/** One status: drag handle, colour, name, description and, unless it is the last of its type, delete. */
export const StatusRow = ({
  status,
  canManage,
  removable,
}: {
  status: Status;
  canManage: boolean;
  /** False for the last status of its type: the team keeps one of each. */
  removable: boolean;
}) => {
  const { t } = useTranslation('operation');

  const update = useMutation(
    orpc.statuses.update.mutationOptions(useMutationHandlers([orpc.statuses.key()])),
  );

  const sortable = useSortableRow(status.id, !canManage);

  return (
    <li {...sortable.row}>
      {canManage && (
        <DragHandle
          className="mt-1.5"
          aria-label={t('reorder-status', 'Move {{name}}', { name: status.name })}
          {...sortable.handle}
        />
      )}
      <span className="mt-2">
        <StatusIcon type={status.type} color={status.color} />
      </span>
      <ColorPicker
        aria-label={t('status-color', 'Colour of {{name}}', { name: status.name })}
        colors={COLORS}
        value={status.color}
        disabled={!canManage}
        onValueChange={(color) => update.mutate({ id: status.id, color })}
        className="size-7 shrink-0"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <BlurField
          key={status.name}
          label={t('status-name', 'Status name')}
          className="h-8"
          required
          disabled={!canManage}
          value={status.name}
          onSave={(name) => update.mutate({ id: status.id, name })}
        />
        <BlurField
          key={status.description}
          label={t('status-description', 'Description of {{name}}', { name: status.name })}
          placeholder={t('status-description-hint', 'What this status means (optional)')}
          className="h-7"
          disabled={!canManage}
          value={status.description}
          onSave={(description) => update.mutate({ id: status.id, description })}
        />
      </div>
      {canManage && removable && <RemoveStatus status={status} />}
    </li>
  );
};
