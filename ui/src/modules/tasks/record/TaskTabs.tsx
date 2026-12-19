import { IconPlus, IconSubtask } from '@tabler/icons-react';
import { Button, Spinner, type TRecordSlotProps, useOpenRecord } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { RecordRows } from '~/components/RecordRows.tsx';
import { ErrorState } from '~/components/States.tsx';
import { useMembers } from '~/lib/members.ts';
import { useMe } from '~/lib/me.ts';
import type { Task } from '~/lib/types.ts';
import { RelationSection, SectionButton } from '@/contacts/RelationSection.tsx';
import { TaskRecordRow } from '@/tasks/TaskRecordRow.tsx';
import { useTasks } from '@/tasks/useTasks.ts';
import { TASK_TYPE, useTask } from './taskRecord.ts';

/** The task's sub-tasks by status, a page at a time, each opening on top; Add starts one under it. */
const SubTasks = ({ task }: { task: Task }) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const { openNew } = useOpenRecord();
  const query = useTasks({ parentId: task.id, sort: 'status' });
  const tasks = query.data?.pages.flatMap((page) => page.items) ?? [];
  const members = useMembers(tasks.map((each) => each.assigneeId));

  return (
    <div className="flex flex-col gap-1 p-1">
      <RelationSection
        icon={<IconSubtask />}
        title={t('sub-tasks', 'Sub-tasks')}
        count={query.data?.pages[0]?.totalCount}
        actions={
          me.can('task.create') && (
            <SectionButton
              label={t('add-sub-task', 'Add sub-task')}
              text={t('add-sub-task', 'Add sub-task')}
              icon={<IconPlus />}
              onClick={() => openNew(TASK_TYPE, { teamId: task.teamId, parentId: task.id })}
            />
          )
        }
      >
        <RecordRows loading={query.isPending} error={query.error} empty={!tasks.length}>
          {tasks.map((each) => (
            <TaskRecordRow
              key={each.id}
              task={each}
              assignee={members.get(each.assigneeId ?? '')}
            />
          ))}
        </RecordRows>
      </RelationSection>
      {query.hasNextPage && (
        <Button
          variant="outline"
          size="sm"
          className="m-1 self-start"
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          {t('load-more', 'Load more')}
        </Button>
      )}
    </div>
  );
};

/** Sub-tasks: the tasks under this one. */
export const TaskSubTasksTab = ({ contentId }: TRecordSlotProps) => {
  const { task, error, retry } = useTask(contentId);

  if (error) return <ErrorState error={error} retry={retry} />;

  if (!task) return <Spinner />;

  return <SubTasks task={task} />;
};
