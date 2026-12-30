import { IconPlus, IconSubtask } from '@tabler/icons-react';
import { Spinner, type TRecordSlotProps, useOpenRecord } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { RecordRows } from '~/components/RecordRows.tsx';
import { ScrollMore } from '~/components/ScrollMore.tsx';
import { ErrorState } from '~/components/States.tsx';
import { useMembers } from '~/lib/members.ts';
import { useMe } from '~/lib/me.ts';
import type { Task } from '~/lib/types.ts';
import { RelationSection, SectionButton } from '@/contacts/RelationSection.tsx';
import { TaskRecordRow } from '@/tasks/TaskRecordRow.tsx';
import { useTasks } from '@/tasks/useTasks.ts';
import { TaskDescription } from './TaskDescription.tsx';
import { TASK_TYPE, useTask } from './taskRecord.ts';

/** The task's sub-tasks by status, loading more as they scroll; Add starts one under it. */
const SubTasks = ({ task }: { task: Task }) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const { openNew } = useOpenRecord();
  const query = useTasks({ parentId: task.id, sort: 'status' });
  const tasks = query.data?.pages.flatMap((page) => page.items) ?? [];
  const members = useMembers(tasks.map((each) => each.assigneeId));

  return (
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
          <TaskRecordRow key={each.id} task={each} assignee={members.get(each.assigneeId ?? '')} />
        ))}
      </RecordRows>
      {tasks.length > 0 && <ScrollMore query={query} pending={false} />}
    </RelationSection>
  );
};

/** Description, in the panel: its own tab, so Detail is the fields. Its page has it on Overview. */
export const TaskDescriptionTab = ({ contentId }: TRecordSlotProps) => {
  const me = useMe();
  const { task, error, retry } = useTask(contentId);

  if (error) return <ErrorState error={error} retry={retry} />;

  if (!task) return <Spinner />;

  return (
    <div className="p-3">
      <TaskDescription task={task} disabled={!me.can('task.update')} />
    </div>
  );
};

/** Sub-tasks, in the panel: the tasks under this one. */
export const TaskSubTasksTab = ({ contentId }: TRecordSlotProps) => {
  const { task, error, retry } = useTask(contentId);

  if (error) return <ErrorState error={error} retry={retry} />;

  if (!task) return <Spinner />;

  return (
    <div className="p-1">
      <SubTasks task={task} />
    </div>
  );
};

/**
 * Overview, the task's own page opens on it: the description with room to write, then the
 * sub-tasks, as an issue's page reads. The fields stay beside it on Detail.
 */
export const TaskOverviewTab = ({ contentId }: TRecordSlotProps) => {
  const me = useMe();
  const { task, error, retry } = useTask(contentId);

  if (error) return <ErrorState error={error} retry={retry} />;

  if (!task) return <Spinner />;

  return (
    <div className="flex w-full flex-col gap-6 px-6 py-4">
      <TaskDescription task={task} disabled={!me.can('task.update')} />
      <SubTasks task={task} />
    </div>
  );
};
