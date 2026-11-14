import { toast } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ErrorState } from '../components/States.tsx';
import { useMe } from '../lib/me.ts';
import type { Status, Task } from '../lib/types.ts';
import { useWide } from '../lib/useWide.ts';
import { BoardView } from './BoardView.tsx';
import { BulkBar } from './BulkBar.tsx';
import type { TaskGroup } from './TaskGroup.tsx';
import { ListFooter, ListSkeleton, TaskList } from './TaskList.tsx';
import { shownChange } from './TaskRow.tsx';
import { useGroups, useRowLookups } from './useRowLookups.ts';
import type { Selection } from './useSelection.ts';
import { type RowChanges, useTaskUpdate } from './useTaskChanges.ts';
import type { useTasks } from './useTasks.ts';

export type View = 'list' | 'board';

type Props = {
  query: ReturnType<typeof useTasks>;
  tasks: Task[];
  view: View;
  /** One team's statuses group the tasks; without, status types do. */
  teamId: string | undefined;
  grouped: boolean;
  showProject: boolean;
  selection: Selection;
  empty: ReactNode;
  onCreate?: (status: Status) => void;
};

/**
 * A row's or card's change, shown before the API answers. A card dropped in
 * a group gets the group's status, or its team's first of the group's type.
 */
const useChanges = (statuses: Map<string, Status[]>) => {
  const { t } = useTranslation('operation');
  const update = useTaskUpdate();

  const change = (task: Task, changes: RowChanges) =>
    void update.change(task, changes, shownChange(changes, statuses.get(task.teamId) ?? []));

  const move = (task: Task, group: TaskGroup) => {
    const status =
      group.status ?? statuses.get(task.teamId)?.find((each) => each.type === group.type);

    if (status) change(task, { statusId: status.id });
    else {
      toast({
        variant: 'destructive',
        title: t('no-status-of-type', "The task's team has no status of this type"),
      });
    }
  };

  return { change, move };
};

/** The list or board with its loading, error and empty states, and the bulk bar. */
export const TaskViews = ({
  query,
  tasks,
  view,
  teamId,
  grouped,
  showProject,
  selection,
  empty,
  onCreate,
}: Props) => {
  const wide = useWide();
  const me = useMe();
  const lookups = useRowLookups(tasks, teamId);
  const teamStatuses = teamId ? lookups.statuses.get(teamId) : undefined;
  const board = view === 'board';
  const groups = useGroups(tasks, teamStatuses, board);
  const { change, move } = useChanges(lookups.statuses);
  const canUpdate = me.can('task.update');

  if (query.error) return <ErrorState error={query.error} retry={() => void query.refetch()} />;

  if (query.isPending) return <ListSkeleton />;

  if (!tasks.length) return <>{empty}</>;

  const footer = (
    <ListFooter
      shown={tasks.length}
      total={query.data.pages[0]?.totalCount ?? 0}
      more={query.hasNextPage}
      loading={query.isFetchingNextPage}
      onMore={() => void query.fetchNextPage()}
    />
  );

  return (
    <>
      {board ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <BoardView
            groups={groups}
            lookups={lookups}
            canUpdate={canUpdate}
            onCreate={onCreate}
            onMove={move}
          />
          {footer}
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <TaskList
            groups={grouped ? groups : [{ key: 'all', name: '', type: 0, color: '', tasks }]}
            grouped={grouped}
            lookups={lookups}
            selection={selection}
            wide={wide}
            showProject={showProject}
            canUpdate={canUpdate}
            onCreate={onCreate}
            onChange={change}
          />
          {footer}
          {/* Room for the bulk bar, so it never covers the last rows. */}
          {selection.ids.length > 0 && <div className="h-20" aria-hidden />}
        </div>
      )}
      <BulkBar
        tasks={tasks.filter((task) => selection.has(task.id))}
        statuses={lookups.statuses}
        onClear={selection.clear}
      />
    </>
  );
};
