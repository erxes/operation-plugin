import { IconChevronDown, IconChevronRight, IconPlus } from '@tabler/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import { Button, Checkbox, cn, RecordList, Skeleton, stored } from 'erxes-ui';
import { useAtom } from 'jotai';
import { z } from 'zod';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StatusIcon } from '~/components/icons.tsx';
import { RowError } from '~/components/States.tsx';
import { taskRef } from '~/lib/format.ts';
import { useMe } from '~/lib/me.ts';
import type { Status, Task, TaskFilter } from '~/lib/types.ts';
import { useLoadMore } from '~/lib/useLoadMore.ts';
import { useWide } from '~/lib/useWide.ts';
import { TasksCommandBar } from './TasksCommandBar.tsx';
import { TaskRow } from './TaskRow.tsx';
import { type TaskGroup, useGroups, useRowLookups } from './useRowLookups.ts';
import { useRowKeys } from './useTaskKeys.ts';
import {
  inGroup,
  loadedTasks,
  type TaskCounts,
  useGroupTasks,
  useTasks,
  useTeamStatuses,
} from './useTasks.ts';

const PAGE = 50;

/** The groups folded away, kept in this browser; a folded group loads nothing. */
const foldedGroups = stored({
  key: 'erxes:operation:folded-task-groups',
  schema: z.array(z.string().max(100)).max(200),
  initial: [],
});

type Props = {
  counts: TaskCounts;
  filter: TaskFilter;
  /** One team's statuses group the tasks; without, status types do. */
  teamId: string | undefined;
  /** False when sorted by date: one list with no headers. */
  grouped: boolean;
  showProject: boolean;
  empty: ReactNode;
  onCreate?: (status: Status) => void;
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
          wide={wide}
          showProject={showProject}
          canUpdate={me.can('task.update')}
        />
      )}
    />
  );
};

/** Skeleton rows while a page loads, and the point that loads the next as it scrolls into view. */
const More = ({
  query,
  pending,
}: {
  query: Parameters<typeof useLoadMore>[0] & {
    error: Error | null;
    refetch: () => Promise<unknown>;
  };
  pending: boolean;
}) => {
  const sentinel = useLoadMore(query);

  if (query.error) return <RowError error={query.error} retry={() => void query.refetch()} />;

  return (
    <>
      {(pending || query.isFetchingNextPage) && (
        <div aria-hidden className="flex flex-col gap-1 p-2">
          {[0, 1, 2].map((key) => (
            <Skeleton key={key} className="h-9" />
          ))}
        </div>
      )}
      <div ref={sentinel} className="h-px" aria-hidden />
    </>
  );
};

/** Picks or drops every loaded row of a group; shows on hover until something is picked. */
const GroupCheckbox = ({ label, ids }: { label: string; ids: string[] }) => {
  const { t } = useTranslation('operation');
  const selection = RecordList.useSelection();
  const picked = ids.filter((id) => selection.has(id)).length;

  return (
    <span
      className={cn(
        'flex h-9 w-8 shrink-0 items-center justify-center',
        !picked &&
          'opacity-0 group-hover/list-row:opacity-100 group-focus-within/list-row:opacity-100',
      )}
    >
      <Checkbox
        checked={picked > 0 && picked === ids.length}
        indeterminate={picked > 0 && picked < ids.length}
        disabled={!ids.length}
        aria-label={t('select-all-in', 'Select all in {{group}}', { group: label })}
        onCheckedChange={() => selection.toggleAll(ids)}
      />
    </span>
  );
};

/**
 * A status group: a sticky header that folds it away, with how many tasks match in all, and its
 * own tasks loaded a page at a time as the list scrolls, as in Linear.
 */
const GroupSection = ({
  group,
  filter,
  teamId,
  showProject,
  onCreate,
}: Omit<Props, 'counts' | 'grouped' | 'empty'> & { group: TaskGroup }) => {
  const { t } = useTranslation('operation');
  const [folded, setFolded] = useAtom(foldedGroups);
  const open = !folded.includes(group.key);
  const query = useGroupTasks(filter, group.filter, { limit: PAGE, enabled: open });

  // A task whose status just changed leaves its group before the lists refetch.
  const tasks = (query.data?.pages.flatMap((page) => page.items) ?? []).filter((task) =>
    inGroup(task, group.filter),
  );

  const panelId = `operation-tasks-${group.key}`;
  const { status } = group;

  return (
    <section aria-label={group.name}>
      <div className="group/list-row sticky top-0 z-10 flex h-9 items-center gap-1 border-b bg-muted px-2 text-xs font-medium">
        <GroupCheckbox label={group.name} ids={tasks.map((task) => task.id)} />
        <Button
          variant="ghost"
          size="sm"
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          onClick={() =>
            setFolded((keys) =>
              open ? [...keys, group.key] : keys.filter((key) => key !== group.key),
            )
          }
        >
          {open ? <IconChevronDown aria-hidden /> : <IconChevronRight aria-hidden />}
          <StatusIcon type={group.type} color={group.color} />
          {group.name}
          <span className="text-muted-foreground tabular-nums">{group.total}</span>
        </Button>
        {onCreate && status && (
          <span className="ml-auto flex items-center">
            <Button
              variant="ghost"
              size="icon"
              aria-label={t('new-task-in', 'New task in {{name}}', { name: group.name })}
              onClick={() => onCreate(status)}
            >
              <IconPlus />
            </Button>
          </span>
        )}
      </div>
      {open && (
        <div id={panelId}>
          <Rows
            id={group.key}
            label={group.name}
            tasks={tasks}
            teamId={teamId}
            showProject={showProject}
          />
          <More query={query} pending={query.isPending} />
        </div>
      )}
    </section>
  );
};

/** Sorted by date: one list, loaded a page at a time as it scrolls. */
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
      <More query={query} pending={query.isPending} />
    </>
  );
};

/**
 * The tasks as a list, grouped by status (one team's statuses, or status types across teams)
 * while sorted by status. Each group loads its own tasks, so every status shows from the start.
 */
export const TasksList = ({ counts, grouped, empty, ...props }: Props) => {
  const statuses = useTeamStatuses(props.teamId ? [props.teamId] : []);
  const groups = useGroups(props.teamId ? statuses.get(props.teamId) : undefined, counts, false);

  if (!counts) return <RecordList.Skeleton />;

  if (!counts.totalCount) return <>{empty}</>;

  return (
    <RecordList.Provider listId="operation_tasks">
      <div className="min-h-0 flex-1 overflow-y-auto hide-scroll">
        {grouped ? (
          groups.map((group) => <GroupSection key={group.key} group={group} {...props} />)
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
