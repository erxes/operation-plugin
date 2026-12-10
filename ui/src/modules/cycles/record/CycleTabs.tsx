import { IconClipboardText, IconPlus } from '@tabler/icons-react';
import { Button, Spinner, type TRecordSlotProps, useOpenRecord } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { RecordRows } from '~/components/RecordRows.tsx';
import { ErrorState } from '~/components/States.tsx';
import { useMe } from '~/lib/me.ts';
import { useMembers } from '~/lib/members.ts';
import { RelationSection, SectionButton } from '@/contacts/RelationSection.tsx';
import { TASK_TYPE } from '@/tasks/record/taskRecord.ts';
import { TaskRecordRow } from '@/tasks/TaskRecordRow.tsx';
import { useTasks } from '@/tasks/useTasks.ts';
import { CycleReport } from '@/cycles/CycleReport.tsx';
import { useCycle } from './cycleRecord.ts';

/**
 * Tasks: a header with the count and, while the cycle is open, Add task; then the cycle's tasks
 * by status, each opening on top in the same panel.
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
      <RelationSection
        icon={<IconClipboardText />}
        title={t('tasks', 'Tasks')}
        count={tasks.data?.pages[0]?.totalCount}
        actions={
          cycle &&
          !cycle.isCompleted &&
          me.can('task.create') && (
            <SectionButton
              label={t('add-task', 'Add task')}
              text={t('add-task', 'Add task')}
              icon={<IconPlus />}
              onClick={() => openNew(TASK_TYPE, { teamId: cycle.teamId, cycleId: cycle.id })}
            />
          )
        }
      >
        <RecordRows loading={tasks.isPending} error={tasks.error} empty={!items.length}>
          {items.map((task) => (
            <TaskRecordRow
              key={task.id}
              task={task}
              assignee={members.get(task.assigneeId ?? '')}
            />
          ))}
        </RecordRows>
      </RelationSection>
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
