import {
  type InfiniteData,
  type QueryClient,
  useInfiniteQuery,
  useQueries,
  useQuery,
} from '@tanstack/react-query';
import { useLive } from '~/lib/live.ts';
import {
  type Status,
  STATUS_TYPE_ORDER,
  type Task,
  type TaskFilter,
  type TaskPage,
} from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';

/** The first page's cursor: none, typed as the cursor so `infiniteOptions` infers it. */
const noCursor = (): string | undefined => undefined;

/** Tasks matching `filter`, a page of 50 at a time; another member's change refetches. */
export const useTasks = (filter: TaskFilter, enabled = true) => {
  useLive(['tasks'], [orpc.tasks.list.key()]);

  return useInfiniteQuery({
    ...orpc.tasks.list.infiniteOptions({
      input: (cursor) => ({ ...filter, cursor, limit: 50 }),
      initialPageParam: noCursor(),
      getNextPageParam: (page) => page.nextCursor ?? undefined,
    }),
    enabled,
  });
};

/**
 * How many tasks match `filter`, in all and in each status; another member's change refetches
 * these and every list the page shows.
 */
export const useTaskCounts = ({ sort: _sort, ...filter }: TaskFilter) => {
  useLive(['tasks'], [orpc.tasks.list.key(), orpc.tasks.counts.key()]);

  return useQuery(orpc.tasks.counts.queryOptions({ input: filter }));
};

export type TaskCounts = ReturnType<typeof useTaskCounts>['data'];

/** A board column or list group: one status, or one status type across teams. */
export type GroupFilter = { statusId: string } | { statusType: number };

export const inGroup = (task: Task, group: GroupFilter) =>
  'statusId' in group ? task.statusId === group.statusId : task.statusType === group.statusType;

/**
 * A group's tasks, newest first when the page orders by Newest and last updated first otherwise,
 * `limit` at a time; the page's live signal refetches them.
 */
export const useGroupTasks = (
  filter: TaskFilter,
  group: GroupFilter,
  { limit, enabled }: { limit: number; enabled: boolean },
) =>
  useInfiniteQuery({
    ...orpc.tasks.list.infiniteOptions({
      input: (cursor) => ({
        ...filter,
        ...group,
        sort: filter.sort === 'created' ? ('created' as const) : ('updated' as const),
        cursor,
        limit,
      }),
      initialPageParam: noCursor(),
      getNextPageParam: (page) => page.nextCursor ?? undefined,
    }),
    enabled,
  });

/** How many tasks match in all; counting stops at 10,000 (`capped`). */
export type Total = { count: number; capped: boolean };

export const totalOf = (counts: TaskCounts): Total | undefined =>
  counts && { count: counts.totalCount, capped: counts.totalCapped };

/** How many tasks match in a group: its status's, or those of every status of its type. */
export const countIn = (counts: TaskCounts, group: GroupFilter) =>
  (counts?.statusCounts ?? [])
    .filter((row) =>
      'statusId' in group ? row.statusId === group.statusId : row.statusType === group.statusType,
    )
    .reduce((sum, row) => sum + row.count, 0);

/** Every task any loaded list holds, by id: the selection's and a dragged card's. */
export const loadedTasks = (queryClient: QueryClient) =>
  new Map(
    queryClient
      .getQueriesData<InfiniteData<TaskPage>>({
        queryKey: orpc.tasks.list.key({ type: 'infinite' }),
      })
      .flatMap(([, data]) => data?.pages.flatMap((page) => page.items) ?? [])
      .map((task) => [task.id, task]),
  );

/** Every team, by id: tasks show their team's key. */
export const useTeamsById = () => {
  const { data = [] } = useQuery(orpc.teams.list.queryOptions({ input: {} }));

  return new Map(data.map((team) => [team.id, team]));
};

const byTypeOrder = (a: Status, b: Status) =>
  STATUS_TYPE_ORDER.indexOf(a.type) - STATUS_TYPE_ORDER.indexOf(b.type) || a.order - b.order;

/** Each team's statuses in board order: type (backlog first), then the team's order. */
export const useTeamStatuses = (teamIds: string[]) => {
  const ids = [...new Set(teamIds)].toSorted();

  const results = useQueries({
    queries: ids.map((teamId) => orpc.statuses.list.queryOptions({ input: { teamId } })),
  });

  return new Map(
    ids.map((teamId, index) => [teamId, (results[index]?.data ?? []).toSorted(byTypeOrder)]),
  );
};
