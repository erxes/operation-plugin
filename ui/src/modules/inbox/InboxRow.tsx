import type { Notification } from '@erxes/core-contract';
import {
  IconBellOff,
  IconCircleDot,
  IconMail,
  IconMailOpened,
  IconTrash,
} from '@tabler/icons-react';
import { Button, cn, RelativeDateDisplay, Tooltip } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StatusIcon } from '~/components/icons.tsx';
import { MemberAvatar } from '~/components/MemberAvatar.tsx';
import { taskRef } from '~/lib/format.ts';
import type { Member } from '~/lib/members.ts';
import type { Status, Task, Team } from '~/lib/types.ts';
import { type InboxRow as Row, MENTION } from './useInbox.ts';

/** What happened, without the task's name the row already shows. */
const useWhatHappened = () => {
  const { t } = useTranslation('operation');

  return (notification: Notification, task: Task | undefined) => {
    if (notification.kind === MENTION) {
      return notification.body
        ? t('inbox-mentioned-body', 'Mentioned you: {{text}}', { text: notification.body })
        : t('inbox-mentioned', 'Mentioned you');
    }

    // "Billing is assigned to you" under "Billing" reads "Assigned to you".
    if (task && notification.title.startsWith(`${task.name} `)) {
      const rest = notification.title.slice(task.name.length + 1).replace(/^is /, '');

      return rest.charAt(0).toUpperCase() + rest.slice(1);
    }

    return notification.title;
  };
};

/** An action that shows on hover or focus. */
const RowAction = ({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) => (
  <Tooltip>
    <Tooltip.Trigger
      render={
        <Button variant="ghost" size="icon" aria-label={label} onClick={onClick}>
          {children}
        </Button>
      }
    />
    <Tooltip.Content>{label}</Tooltip.Content>
  </Tooltip>
);

export type InboxRowProps = {
  row: Row;
  task: Task | undefined;
  team: Team | undefined;
  status: Status | undefined;
  actor: Member | undefined;
  picked: boolean;
  onOpen: (row: Row) => void;
  onRead: (row: Row, read: boolean) => void;
  onDelete: (row: Row) => void;
  /** Stop following the task; only for a task's row. */
  onUnsubscribe?: (task: Task) => void;
};

/** Read or unread, unsubscribe and delete, shown on hover or focus (always on touch). */
const RowActions = ({
  row,
  task,
  onRead,
  onDelete,
  onUnsubscribe,
}: Pick<InboxRowProps, 'row' | 'task' | 'onRead' | 'onDelete' | 'onUnsubscribe'>) => {
  const { t } = useTranslation('operation');
  const unread = row.unreadIds.length > 0;

  return (
    <span className="flex shrink-0 items-center gap-0.5 pr-2 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100">
      {unread ? (
        <RowAction label={t('mark-read', 'Mark as read')} onClick={() => onRead(row, true)}>
          <IconMailOpened />
        </RowAction>
      ) : (
        <RowAction label={t('mark-unread', 'Mark as unread')} onClick={() => onRead(row, false)}>
          <IconMail />
        </RowAction>
      )}
      {task && onUnsubscribe && (
        <RowAction label={t('unsubscribe', 'Unsubscribe')} onClick={() => onUnsubscribe(task)}>
          <IconBellOff />
        </RowAction>
      )}
      <RowAction
        label={t('delete-notification', 'Delete notification')}
        onClick={() => onDelete(row)}
      >
        <IconTrash />
      </RowAction>
    </span>
  );
};

/** The task (or the notification's title) over what happened. */
const RowText = ({
  row,
  task,
  team,
  status,
}: Pick<InboxRowProps, 'row' | 'task' | 'team' | 'status'>) => {
  const whatHappened = useWhatHappened();

  return (
    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
      <span
        className={cn(
          'flex min-w-0 items-center gap-1.5 text-sm',
          row.unreadIds.length > 0 ? 'font-semibold' : 'text-muted-foreground',
        )}
      >
        {task && (
          <>
            <StatusIcon type={task.statusType} color={status?.color} />
            <span className="shrink-0 tabular-nums text-muted-foreground">
              {taskRef(team?.key, task.number)}
            </span>
          </>
        )}
        <span className="truncate">{task?.name ?? row.latest.title}</span>
      </span>
      <span className="truncate text-xs text-muted-foreground">
        {whatHappened(row.latest, task)}
      </span>
    </span>
  );
};

/** One record's notifications: what last happened, who did it and when; unread ones are bold. */
export const InboxRow = (props: InboxRowProps) => {
  const { row, actor, picked, onOpen } = props;
  const { t } = useTranslation('operation');
  const { latest } = row;
  const unread = row.unreadIds.length > 0;

  return (
    <li
      className={cn('group flex items-center border-b hover:bg-accent/50', picked && 'bg-accent')}
    >
      <button
        type="button"
        onClick={() => onOpen(row)}
        aria-current={picked ? 'true' : undefined}
        className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2.5 text-left"
      >
        <MemberAvatar member={actor} pending={latest.actorType === 'user'} size="md" />
        <RowText {...props} />
        <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
          <RelativeDateDisplay value={latest.createdAt} render={<span />}>
            <RelativeDateDisplay.Value value={latest.createdAt} />
          </RelativeDateDisplay>
          <IconCircleDot
            className={cn('size-2.5 fill-primary text-primary', !unread && 'opacity-0')}
            aria-label={unread ? t('unread', 'Unread') : undefined}
          />
        </span>
      </button>
      <RowActions {...props} />
    </li>
  );
};
