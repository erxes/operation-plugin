import { IconPlus } from '@tabler/icons-react';
import { Button, Spinner, type TRecordSlotProps, useFormat, useOpenRecord } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { StatusIcon } from '../../components/icons.tsx';
import { RecordRow, RecordRows } from '../../components/RecordRows.tsx';
import { ErrorState } from '../../components/States.tsx';
import { taskRef } from '../../lib/format.ts';
import { useMe } from '../../lib/me.ts';
import { STATUS_TYPE_LABELS } from '../../lib/types.ts';
import { TASK_TYPE } from '../../tasks/record/taskRecord.ts';
import { useOpenTask } from '../../tasks/useOpenTask.ts';
import { useTasks, useTeamsById } from '../../tasks/useTasks.ts';
import { CycleReport } from '../CycleReport.tsx';
import { useCycle } from './cycleRecord.ts';

/**
 * Tasks: the cycle's tasks by status, each opening on top in the same panel; Add starts one in
 * the cycle while it is open.
 */
export const CycleTasksTab = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const format = useFormat();
  const openTask = useOpenTask();
  const { openNew } = useOpenRecord();
  const { data: cycle } = useCycle(contentId);
  const tasks = useTasks({ cycleId: contentId, sort: 'status' });
  const teams = useTeamsById();
  const items = tasks.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <div className="flex flex-col gap-1 p-1">
      <RecordRows loading={tasks.isPending} error={tasks.error} empty={!items.length}>
        {items.map((task) => (
          <RecordRow
            key={task.id}
            onOpen={() => openTask(task.id)}
            icon={<StatusIcon type={task.statusType} className="size-3.5" />}
            name={`${taskRef(teams.get(task.teamId)?.name, task.number)} ${task.name}`}
            status={t(...(STATUS_TYPE_LABELS[task.statusType] ?? ['', '']))}
            date={task.targetDate ? format.date(task.targetDate) : ''}
          />
        ))}
      </RecordRows>
      {tasks.hasNextPage && (
        <Button
          variant="ghost"
          size="sm"
          className="self-start"
          disabled={tasks.isFetchingNextPage}
          onClick={() => void tasks.fetchNextPage()}
        >
          {t('load-more', 'Load more')}
        </Button>
      )}
      {cycle && !cycle.isCompleted && me.can('task.create') && (
        <Button
          variant="ghost"
          size="sm"
          className="self-start"
          onClick={() => openNew(TASK_TYPE, { teamId: cycle.teamId, cycleId: cycle.id })}
        >
          <IconPlus />
          {t('add-task', 'Add task')}
        </Button>
      )}
    </div>
  );
};

/** Report: the cycle's progress, its burn-up chart and who did what. */
export const CycleReportTab = ({ contentId }: TRecordSlotProps) => {
  const cycle = useCycle(contentId);

  if (cycle.error) return <ErrorState error={cycle.error} retry={() => void cycle.refetch()} />;

  if (!cycle.data) return <Spinner />;

  return <CycleReport cycle={cycle.data} />;
};
