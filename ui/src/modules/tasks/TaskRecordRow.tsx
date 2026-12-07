import { useFormat } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StatusIcon } from '~/components/icons.tsx';
import { RecordRow } from '~/components/RecordRows.tsx';
import { taskRef } from '~/lib/format.ts';
import { STATUS_TYPE_LABELS, type Task } from '~/lib/types.ts';
import { useOpenTask } from './useOpenTask.ts';
import { useTeamsById } from './useTasks.ts';

/**
 * A task in a panel tab's list: its key and name, status and due date; a click opens it on top.
 * `action` is a button beside it.
 */
export const TaskRecordRow = ({ task, action }: { task: Task; action?: ReactNode }) => {
  const { t } = useTranslation('operation');
  const format = useFormat();
  const openTask = useOpenTask();
  const team = useTeamsById().get(task.teamId);

  return (
    <RecordRow
      onOpen={() => openTask(task.id)}
      icon={<StatusIcon type={task.statusType} className="size-3.5" />}
      name={`${taskRef(team?.key, task.number)} ${task.name}`}
      status={t(...(STATUS_TYPE_LABELS[task.statusType] ?? ['', '']))}
      date={task.targetDate ? format.date(task.targetDate) : ''}
      action={action}
    />
  );
};
