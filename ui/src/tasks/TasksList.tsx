import { IconPlus } from '@tabler/icons-react';
import { Button, RecordList, type RecordListGroup } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StatusIcon } from '../components/icons.tsx';
import { taskRef } from '../lib/format.ts';
import { useMe } from '../lib/me.ts';
import type { Status, Task } from '../lib/types.ts';
import { useWide } from '../lib/useWide.ts';
import { TasksCommandBar } from './TasksCommandBar.tsx';
import { TasksFooter } from './TasksBoard.tsx';
import { TaskRow } from './TaskRow.tsx';
import { type TaskGroup, useGroups, useRowLookups } from './useRowLookups.ts';
import { useRowKeys } from './useTaskKeys.ts';
import type { useTasks } from './useTasks.ts';

type Props = {
  query: ReturnType<typeof useTasks>;
  tasks: Task[];
  /** One team's statuses group the tasks; without, status types do. */
  teamId: string | undefined;
  /** False when sorted by date: one list with no headers. */
  grouped: boolean;
  showProject: boolean;
  empty: ReactNode;
  onCreate?: (status: Status) => void;
};

/** The selection's keys and command bar; inside the list's provider. */
const ListSelection = ({ tasks }: { tasks: Task[] }) => {
  const selection = RecordList.useSelection();

  useRowKeys({ toggle: selection.toggle, clear: selection.clear });

  return (
    <TasksCommandBar
      tasks={tasks.filter((task) => selection.has(task.id))}
      onClear={selection.clear}
    />
  );
};

/** A status group's header: its icon, and a "+" that starts a task in it. */
const useListGroups = (groups: TaskGroup[], onCreate?: (status: Status) => void) => {
  const { t } = useTranslation('operation');

  return groups.map((group): RecordListGroup<Task> => ({
    id: group.key,
    label: group.name,
    icon: <StatusIcon type={group.type} color={group.color} />,
    rows: group.tasks,
    action: onCreate && group.status && (
      <Button
        variant="ghost"
        size="icon"
        aria-label={t('new-task-in', 'New task in {{name}}', { name: group.name })}
        onClick={() => group.status && onCreate(group.status)}
      >
        <IconPlus />
      </Button>
    ),
  }));
};

/**
 * The tasks as a list, grouped by status (one team's statuses, or status types across teams)
 * while sorted by status. Each property changes in place; the name opens the task.
 */
export const TasksList = ({
  query,
  tasks,
  teamId,
  grouped,
  showProject,
  empty,
  onCreate,
}: Props) => {
  const wide = useWide();
  const me = useMe();
  const lookups = useRowLookups(tasks, teamId);
  const statusGroups = useGroups(tasks, teamId ? lookups.statuses.get(teamId) : undefined, false);
  const groups = useListGroups(statusGroups, onCreate);

  if (query.isPending) return <RecordList.Skeleton />;

  if (!tasks.length) return <>{empty}</>;

  return (
    <RecordList.Provider listId="operation_tasks">
      <div className="min-h-0 flex-1 overflow-y-auto hide-scroll">
        <RecordList<Task>
          groups={grouped ? groups : [{ id: 'all', label: '', rows: tasks }]}
          grouped={grouped}
          rowId={(task) => task.id}
          rowLabel={(task) => taskRef(lookups.teams.get(task.teamId)?.name, task.number)}
          renderRow={(task) => (
            <TaskRow
              task={task}
              team={lookups.teams.get(task.teamId)}
              statuses={lookups.statuses.get(task.teamId) ?? []}
              tags={task.tagIds.flatMap((id) => lookups.tagsById.get(id) ?? [])}
              wide={wide}
              showProject={showProject}
              canUpdate={me.can('task.update')}
            />
          )}
        />
        <TasksFooter query={query} shown={tasks.length} />
        {/* Room for the command bar, so it never covers the last rows. */}
        <div className="h-20" aria-hidden />
      </div>
      <ListSelection tasks={tasks} />
    </RecordList.Provider>
  );
};
