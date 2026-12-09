import { IconCalendar, IconClipboardText } from '@tabler/icons-react';
import { useFormat } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StatusIcon } from '~/components/icons.tsx';
import { MemberLabel } from '~/components/MemberAvatar.tsx';
import { RecordDetail, RecordRow } from '~/components/RecordRows.tsx';
import { taskRef } from '~/lib/format.ts';
import type { Member } from '~/lib/members.ts';
import { isClosed, STATUS_TYPE_COLORS, STATUS_TYPE_LABELS, type Task } from '~/lib/types.ts';
import { overdue } from './TaskCells.tsx';
import { useOpenTask } from './useOpenTask.ts';
import { useTeamsById } from './useTasks.ts';

/**
 * A task in a panel tab's list: its key and name, then its status, assignee and due date (red
 * once late); a done or cancelled task is faded, without its due date. A click opens it on top.
 * `assignee` comes from the list's `useMembers`, so the rows read their members together.
 * `action` is a button beside it.
 */
export const TaskRecordRow = ({
  task,
  assignee,
  action,
}: {
  task: Task;
  assignee: Member | undefined;
  action?: ReactNode;
}) => {
  const { t } = useTranslation('operation');
  const format = useFormat();
  const openTask = useOpenTask();
  const team = useTeamsById().get(task.teamId);
  const closed = isClosed(task.statusType);

  return (
    <RecordRow
      onOpen={() => openTask(task.id)}
      icon={<IconClipboardText />}
      reference={taskRef(team?.key, task.number)}
      name={task.name}
      closed={closed}
      details={
        <>
          <RecordDetail
            icon={
              <StatusIcon
                type={task.statusType}
                color={STATUS_TYPE_COLORS[task.statusType]}
                className="size-3.5"
              />
            }
          >
            {t(...(STATUS_TYPE_LABELS[task.statusType] ?? ['', '']))}
          </RecordDetail>
          <MemberLabel id={task.assigneeId} member={assignee} />
          {task.targetDate && !closed && (
            <RecordDetail
              icon={<IconCalendar aria-hidden className="size-3.5" />}
              className={overdue(task) ? 'text-destructive' : undefined}
            >
              {t('due-on', 'Due {{date}}', { date: format.date(task.targetDate, 'MMM d') })}
            </RecordDetail>
          )}
        </>
      }
      action={action}
    />
  );
};
