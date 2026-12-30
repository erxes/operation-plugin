import { IconDots, IconPencil, IconTrash } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Button, DropdownMenu, useConfirm, useFormat } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { MemberAvatar } from '~/components/MemberAvatar.tsx';
import { memberName, useMember } from '~/lib/members.ts';
import { useMutationHandlers } from '~/lib/mutations.ts';
import type { TimeEntry } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { formatClock, formatDuration } from './duration.ts';
import { useElapsed } from './useTime.ts';

/** A running entry's clock, or a stopped one's length. */
const Length = ({ entry }: { entry: TimeEntry }) => {
  const elapsed = useElapsed(entry.seconds === null ? entry.startedAt : null);

  if (entry.seconds !== null) return <>{formatDuration(entry.seconds)}</>;

  return <span className="text-primary tabular-nums">{formatClock(elapsed)}</span>;
};

/** One stretch of logged time: who, how long, which day, and its note. */
export const TimeEntryRow = ({
  entry,
  canChange,
  onEdit,
}: {
  entry: TimeEntry;
  canChange: boolean;
  onEdit: () => void;
}) => {
  const { t } = useTranslation('operation');
  const format = useFormat();
  const member = useMember(entry.memberId);
  const { confirm } = useConfirm();

  const remove = useMutation(
    orpc.time.remove.mutationOptions(useMutationHandlers([orpc.time.key()])),
  );

  const askRemove = () =>
    void confirm({
      message: t('remove-time-confirm', 'Delete this logged time?'),
      options: { okLabel: t('delete', 'Delete'), variants: { ok: 'destructive' } },
    }).then(() => remove.mutate({ id: entry.id }));

  return (
    <li className="group flex items-start -mx-2 gap-2 rounded-md px-2 py-2 hover:bg-accent">
      <MemberAvatar member={member} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="flex items-baseline gap-2 text-sm">
          <span className="min-w-0 truncate font-medium">{memberName(member)}</span>
          <span className="shrink-0 font-medium tabular-nums">
            <Length entry={entry} />
          </span>
          <span className="ml-auto shrink-0 text-xs text-muted-foreground">
            {format.date(entry.startedAt, 'MMM d')}
          </span>
        </p>
        {entry.note && (
          <p className="text-xs whitespace-pre-wrap text-muted-foreground">{entry.note}</p>
        )}
      </div>
      {canChange && (
        <DropdownMenu>
          <DropdownMenu.Trigger
            render={
              <Button
                variant="ghost"
                size="icon"
                aria-label={t('time-entry-actions', 'Logged time actions')}
              />
            }
          >
            <IconDots />
          </DropdownMenu.Trigger>
          <DropdownMenu.Content align="end">
            <DropdownMenu.Item onClick={onEdit}>
              <IconPencil />
              {t('edit', 'Edit')}
            </DropdownMenu.Item>
            <DropdownMenu.Item variant="destructive" onClick={askRemove}>
              <IconTrash />
              {t('delete', 'Delete')}
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu>
      )}
    </li>
  );
};
