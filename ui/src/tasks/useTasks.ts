import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useLive } from '../lib/live.ts';
import type { TaskFilter } from '../lib/types.ts';
import { orpc } from '../orpc.ts';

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

/** Every team, by id: tasks show their team's key. */
export const useTeamsById = () => {
  const { data = [] } = useQuery(orpc.teams.list.queryOptions({ input: {} }));

  return new Map(data.map((team) => [team.id, team]));
};
