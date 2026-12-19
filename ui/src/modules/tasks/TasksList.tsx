import { useQueryClient } from '@tanstack/react-query';
import { RecordList, stored } from 'erxes-ui';
import { useAtom } from 'jotai';
import { z } from 'zod';
import type { ReactNode } from 'react';
import { ScrollMore } from '~/components/ScrollMore.tsx';
import { taskRef } from '~/lib/format.ts';
import { useMe } from '~/lib/me.ts';
import type { Task, TaskFilter } from '~/lib/types.ts';
import { useWide } from '~/lib/useWide.ts';
import { TasksCommandBar } from './TasksCommandBar.tsx';
import { TaskRow } from './TaskRow.tsx';
import { useRowLookups } from './useRowLookups.ts';
import { type GroupDefaults, type TaskGroup, useSubGroups, useTaskGroups } from './taskGroups.tsx';
import { GroupHeader } from './TaskGroupHeader.tsx';
import { useRowKeys } from './useTaskKeys.ts';
import {
  type GroupBy,
  inGroup,
  loadedTasks,
  type TaskCounts,
  useGroupTasks,
  useTasks,
} from './useTasks.ts';

const PAGE = 50;

/** The groups folded away, kept in this browser; a folded group loads nothing. */
const foldedGroups = stored({
  key: 'erxes:operation:folded-task-groups',
  schema: z.array(z.string().max(100)).max(200),
  initial: [],
});

/** What the tasks group by, and inside each group; nothing for one list with no headers. */
export type TaskGrouping = { by: GroupBy | undefined; sub: GroupBy | undefined };

type Props = {
  counts: TaskCounts;
  filter: TaskFilter;
  /** A team page: its statuses group the tasks, and a group's "+" starts one in it. */
  teamId: string | undefined;
  grouping: TaskGrouping;
  showProject: boolean;
  empty: ReactNode;
  onCreate?: (defaults: GroupDefaults) => void;
};

/** The selection's keys and command bar; inside the list's provider. */
const ListSelection = () => {
  const queryClient = useQueryClient();
  const selection = RecordList.useSelection();
  const loaded = loadedTasks(queryClient);

  useRowKeys({ toggle: selection.toggle, clear: selection.clear });

  return (
    <TasksCommandBar
      tasks={selection.ids.flatMap((id) => loaded.get(id) ?? [])}
      onClear={selection.clear}
    />
  );
};

/** Rows with checkboxes, each property changed in place; the name opens the task. */
const Rows = ({
  id,
  label,
  tasks,
  teamId,
  showProject,
}: {
  id: string;
  label: string;
  tasks: Task[];
  teamId: string | undefined;
  showProject: boolean;
}) => {
  const wide = useWide();
  const me = useMe();
  const lookups = useRowLookups(tasks, teamId);

  return (
    <RecordList<Task>
      groups={[{ id, label, rows: tasks }]}
      grouped={false}
      rowId={(task) => task.id}
      rowLabel={(task) => taskRef(lookups.teams.get(task.teamId)?.key, task.number)}
      renderRow={(task) => (
        <TaskRow
          task={task}
          team={lookups.teams.get(task.teamId)}
          statuses={lookups.statuses.get(task.teamId) ?? []}
          tags={task.tagIds.flatMap((tag) => lookups.tagsById.get(tag) ?? [])}
          summary={lookups.summaries.get(task.id)}
          wide={wide}
          showProject={showProject}
          canUpdate={me.can('task.update')}
        />
      )}
    />
  );
};

type SectionProps = Pick<Props, 'counts' | 'filter' | 'teamId' | 'showProject' | 'onCreate'> & {
  group: TaskGroup;
  /** Groups inside this one; their rows load instead of the group's own. */
  sub?: GroupBy;
  nested?: boolean;
};

/**
 * A group: a sticky header that folds it away, with how many tasks match in all, then its
 * sub-groups or its own tasks, loaded a page at a time as the list scrolls, as in Linear.
 */
const GroupSection = ({ group, sub, nested = false, ...props }: SectionProps) => {
  const [folded, setFolded] = useAtom(foldedGroups);
  const open = !folded.includes(group.key);
  const query = useGroupTasks(props.filter, group.filter, { limit: PAGE, enabled: open && !sub });

  // A task whose group just changed leaves it before the lists refetch.
  const tasks = (query.data?.pages.flatMap((page) => page.items) ?? []).filter((task) =>
    inGroup(task, group.filter),
  );

  const panelId = `operation-tasks-${group.key}`;

  return (
    <section aria-label={group.name}>
      <GroupHeader
        group={group}
        ids={tasks.map((task) => task.id)}
        open={open}
        nested={nested}
        panelId={panelId}
        onToggle={() =>
          setFolded((keys) =>
            open ? [...keys, group.key] : keys.filter((key) => key !== group.key),
          )
        }
        onCreate={props.onCreate}
      />
      {open && (
        <div id={panelId}>
          {sub ? (
            <SubGroups group={group} sub={sub} {...props} />
          ) : (
            <>
              <Rows
                id={group.key}
                label={group.name}
                tasks={tasks}
                teamId={props.teamId}
                showProject={props.showProject}
              />
              <ScrollMore query={query} pending={query.isPending} />
            </>
          )}
        </div>
      )}
    </section>
  );
};

/** A group's sub-groups that have tasks, each folding on its own. */
const SubGroups = ({ group, sub, ...props }: SectionProps & { sub: GroupBy }) => {
  const groups = useSubGroups(sub, props.counts, { teamId: props.teamId, parent: group });

  return groups.map((each) => <GroupSection key={each.key} group={each} nested {...props} />);
};

/** One list with no headers, loaded a page at a time as it scrolls. */
const PlainList = ({
  filter,
  teamId,
  showProject,
}: Pick<Props, 'filter' | 'teamId' | 'showProject'>) => {
  const query = useTasks(filter);
  const tasks = query.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <>
      <Rows id="all" label="" tasks={tasks} teamId={teamId} showProject={showProject} />
      <ScrollMore query={query} pending={query.isPending} />
    </>
  );
};

/** The groups, each loading its own tasks, so every group shows from the start. */
const Groups = ({
  by,
  ...props
}: Omit<Props, 'grouping' | 'empty'> & { by: GroupBy; sub?: GroupBy }) => {
  const groups = useTaskGroups(by, props.counts, { teamId: props.teamId, all: false });

  return groups.map((group) => <GroupSection key={group.key} group={group} {...props} />);
};

/**
 * The tasks as a list: grouped (and sub-grouped) by status, assignee, priority, project or
 * cycle, or one list.
 */
export const TasksList = ({ counts, grouping, empty, ...props }: Props) => {
  if (!counts) return <RecordList.Skeleton />;

  if (!counts.totalCount) return <>{empty}</>;

  return (
    <RecordList.Provider listId="operation_tasks">
      <div className="min-h-0 flex-1 overflow-y-auto hide-scroll">
        {grouping.by ? (
          <Groups by={grouping.by} sub={grouping.sub} counts={counts} {...props} />
        ) : (
          <PlainList {...props} />
        )}
        {/* Room for the command bar, so it never covers the last rows. */}
        <div className="h-20" aria-hidden />
      </div>
      <ListSelection />
    </RecordList.Provider>
  );
};
