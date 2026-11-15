import { IconChecklist } from '@tabler/icons-react';
import { Button, toast, useFormat } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '../components/States.tsx';
import { useMe } from '../lib/me.ts';
import type { Status, Task } from '../lib/types.ts';
import { BoardView } from './BoardView.tsx';
import { type TaskGroup, useGroups, useRowLookups } from './useRowLookups.ts';
import { useTaskUpdate } from './useTaskChanges.ts';
import { totalOf, type useTasks } from './useTasks.ts';

/**
 * A card dropped in a column gets the column's status, or its team's first of
 * the column's type; shown before the API answers.
 */
const useMove = (statuses: Map<string, Status[]>) => {
  const { t } = useTranslation('operation');
  const update = useTaskUpdate();

  return (task: Task, group: TaskGroup) => {
    const status =
      group.status ?? statuses.get(task.teamId)?.find((each) => each.type === group.type);

    if (status) void update.change(task, { statusId: status.id }, { statusType: status.type });
    else {
      toast({
        variant: 'destructive',
        title: t('no-status-of-type', "The task's team has no status of this type"),
      });
    }
  };
};

/** "12 of 80 tasks" and, while more pages wait, the button that loads the next: the board's and the list's. */
export const TasksFooter = ({
  query,
  shown,
}: {
  query: ReturnType<typeof useTasks>;
  shown: number;
}) => {
  const { t } = useTranslation('operation');
  const format = useFormat();
  const total = totalOf(query) ?? { count: 0, capped: false };

  return (
    <footer className="flex items-center justify-between gap-2 p-3 text-xs text-muted-foreground">
      <span aria-live="polite">
        {t('showing-tasks', '{{shown}} of {{total}} tasks', {
          shown,
          count: total.count,
          total: format.count(total.count, total.capped),
        })}
      </span>
      {query.hasNextPage && (
        <Button
          variant="outline"
          size="sm"
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          {query.isFetchingNextPage ? t('loading', 'Loading…') : t('load-more', 'Load more')}
        </Button>
      )}
    </footer>
  );
};

/** Columns per status (one team) or status type (several); cards move between them. */
export const TasksBoard = ({
  query,
  tasks,
  teamId,
  empty,
  onCreate,
}: {
  query: ReturnType<typeof useTasks>;
  tasks: Task[];
  teamId: string | undefined;
  empty: ReactNode;
  onCreate?: (status: Status) => void;
}) => {
  const me = useMe();
  const lookups = useRowLookups(tasks, teamId);
  const groups = useGroups(tasks, teamId ? lookups.statuses.get(teamId) : undefined, true);
  const move = useMove(lookups.statuses);

  if (!query.isPending && !tasks.length) return <>{empty}</>;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <BoardView
        groups={groups}
        lookups={lookups}
        canUpdate={me.can('task.update')}
        onCreate={onCreate}
        onMove={move}
      />
      <TasksFooter query={query} shown={tasks.length} />
    </div>
  );
};

/** No tasks: why, and the way out (clear the filters, or create one). */
export const NoTasks = ({
  action,
  filtered,
  onClear,
}: {
  action?: ReactNode;
  filtered: boolean;
  onClear: () => void;
}) => {
  const { t } = useTranslation('operation');

  return filtered ? (
    <EmptyState
      icon={<IconChecklist />}
      title={t('no-matching-tasks', 'No tasks match these filters')}
      description={t('no-matching-tasks-hint', 'Clear a filter to see more.')}
      action={
        <Button variant="outline" onClick={onClear}>
          {t('clear-filters', 'Clear filters')}
        </Button>
      }
    />
  ) : (
    <EmptyState
      icon={<IconChecklist />}
      title={t('no-tasks', 'No tasks yet')}
      description={t('no-tasks-hint', 'Tasks you create or are given show up here.')}
      action={action}
    />
  );
};
