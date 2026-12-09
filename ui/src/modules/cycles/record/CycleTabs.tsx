import { IconPlus } from '@tabler/icons-react';
import { Button, Spinner, type TRecordSlotProps, useOpenRecord } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { RecordRows } from '~/components/RecordRows.tsx';
import { ErrorState } from '~/components/States.tsx';
import { useMe } from '~/lib/me.ts';
import { useMembers } from '~/lib/members.ts';
import { TASK_TYPE } from '@/tasks/record/taskRecord.ts';
import { TaskRecordRow } from '@/tasks/TaskRecordRow.tsx';
import { useTasks } from '@/tasks/useTasks.ts';
import { CycleReport } from '@/cycles/CycleReport.tsx';
import { useCycle } from './cycleRecord.ts';

/**
 * Tasks: the cycle's tasks by status, each opening on top in the same panel; Add starts one in
 * the cycle while it is open.
 */
export const CycleTasksTab = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const { openNew } = useOpenRecord();
  const { data: cycle } = useCycle(contentId);
  const tasks = useTasks({ cycleId: contentId, sort: 'status' });
  const items = tasks.data?.pages.flatMap((page) => page.items) ?? [];
  const members = useMembers(items.map((task) => task.assigneeId));

  return (
    <div className="flex flex-col gap-1 p-1">
      <RecordRows loading={tasks.isPending} error={tasks.error} empty={!items.length}>
        {items.map((task) => (
          <TaskRecordRow key={task.id} task={task} assignee={members.get(task.assigneeId ?? '')} />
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
