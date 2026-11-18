import { useInfiniteQuery, useQueries, useQuery } from '@tanstack/react-query';
import { useLive } from '~/lib/live.ts';
import { type Status, STATUS_TYPE_ORDER, type TaskFilter } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';

/** Tasks matching `filter`, a page of 50 at a time; another member's change refetches. */
export const useTasks = (filter: TaskFilter) => {
  useLive(['tasks'], [orpc.tasks.list.key()]);

  return useInfiniteQuery(
    orpc.tasks.list.infiniteOptions({
      input: (cursor: string | undefined) => ({ ...filter, cursor, limit: 50 }),
      initialPageParam: undefined,
      getNextPageParam: (page) => page.nextCursor ?? undefined,
    }),
  );
};

/** How many tasks match; counting stops at 10,000 (`capped`). */
export type Total = { count: number; capped: boolean };

/** The first page's total, or undefined while loading. */
export const totalOf = (query: ReturnType<typeof useTasks>): Total | undefined => {
  const first = query.data?.pages[0];

  return first && { count: first.totalCount, capped: first.totalCapped };
};

/** How many tasks match in a group: its status's, or those of every status of its type. */
export const countIn = (
  query: ReturnType<typeof useTasks>,
  group: { type: number; status?: Status },
) =>
  (query.data?.pages[0]?.statusCounts ?? [])
    .filter((row) =>
      group.status ? row.statusId === group.status.id : row.statusType === group.type,
    )
    .reduce((sum, row) => sum + row.count, 0);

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
