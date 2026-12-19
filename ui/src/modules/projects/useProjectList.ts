import { useInfiniteQuery, useQueries, useQuery } from '@tanstack/react-query';
import { type TRecordTableSort, useListFilterParams } from 'erxes-ui';
import { useQueryStates } from 'nuqs';
import { useEffect } from 'react';
import { z } from 'zod';
import { memberName, useMembers } from '~/lib/members.ts';
import { fits } from '~/lib/query.ts';
import { PROJECT_STATUS_ORDER, type ProjectStatus } from '~/lib/projectStatus.ts';
import type { ProjectSummary } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';

/** The orders a list offers; the API sorts all but the lead, whose names are core's. */
export const SORTS = ['status', 'name', 'priority', 'lead', 'targetDate', 'progress'] as const;

export type Sort = (typeof SORTS)[number];

// The order lives in the address beside the filter bar's own keys, so a link keeps the view.
const PARSERS = {
  sort: fits(z.enum(SORTS)),
  desc: fits(z.enum(['1'])),
};

/**
 * The list's order: by status unless picked, each in its natural direction unless flipped. The
 * table's headers read and set it as `tableSort`, which is null until a header is clicked.
 */
export const useProjectSort = () => {
  const [search, set] = useQueryStates(PARSERS, { history: 'push' });
  const descending = search.desc === '1';

  return {
    sort: search.sort ?? 'status',
    descending,
    setSort: (sort: Sort) => void set({ sort: sort === 'status' ? null : sort, desc: null }),
    flip: () => void set({ desc: descending ? null : '1' }),
    tableSort: search.sort
      ? { by: search.sort, direction: descending ? ('desc' as const) : ('asc' as const) }
      : null,
    setTableSort: (next: TRecordTableSort | null) =>
      void set({
        sort: SORTS.find((each) => each === next?.by) ?? null,
        desc: next?.direction === 'desc' ? '1' : null,
      }),
  };
};

const rank = (status: ProjectStatus) => PROJECT_STATUS_ORDER.indexOf(status);

const byLead = (names: Map<string, string>, descending: boolean, grouped: boolean) => {
  const sign = descending ? -1 : 1;
  const name = (project: ProjectSummary) => (project.leadId ? names.get(project.leadId) : '') ?? '';

  return (a: ProjectSummary, b: ProjectSummary) =>
    (grouped ? rank(a.status) - rank(b.status) : 0) ||
    // Projects without a lead go last either way.
    Number(!a.leadId) - Number(!b.leadId) ||
    sign * name(a).localeCompare(name(b));
};

/** The bar's filter and search, and the team: which projects the list and its counts take. */
const useProjectFilter = (teamId: string | undefined) => {
  const bar = useListFilterParams();

  return {
    search: bar.search,
    filter: bar.filter,
    teamIds: teamId ? [teamId] : undefined,
  };
};

/** How many projects the bar picks, in all and in each status: the list's groups. */
export const useProjectCounts = (teamId: string | undefined) => {
  const input = useProjectFilter(teamId);

  return useQuery(orpc.projects.counts.queryOptions({ input }));
};

export type ProjectCounts = ReturnType<typeof useProjectCounts>['data'];

/**
 * The projects the bar's filter and search pick (only `status`'s, if given), in the chosen order,
 * with each one's progress; `grouped` keeps each status together. Sorting by lead loads every
 * page, then orders them by the lead's name here. Nothing loads unless `enabled`.
 */
export const useProjectList = (
  teamId: string | undefined,
  grouped: boolean,
  { status, enabled = true }: { status?: ProjectStatus; enabled?: boolean } = {},
) => {
  const { sort, descending } = useProjectSort();
  const filter = useProjectFilter(teamId);
  const byName = sort === 'lead';

  const query = useInfiniteQuery({
    ...orpc.projects.list.infiniteOptions({
      input: (cursor: string | undefined) => ({
        cursor,
        limit: byName ? 100 : 50,
        ...filter,
        status,
        sort: byName ? 'name' : sort,
        descending: byName ? undefined : descending,
        groupByStatus: grouped || undefined,
      }),
      initialPageParam: undefined,
      getNextPageParam: (page) => page.nextCursor ?? undefined,
    }),
    enabled,
  });

  const { hasNextPage, isFetchingNextPage, fetchNextPage } = query;

  useEffect(() => {
    if (byName && hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [byName, hasNextPage, isFetchingNextPage, fetchNextPage]);

  const loaded = query.data?.pages.flatMap((page) => page.items) ?? [];
  const leads = useMembers(loaded.map((project) => project.leadId));
  const names = new Map([...leads].map(([id, member]) => [id, memberName(member)]));

  const projects = byName ? loaded.toSorted(byLead(names, descending, grouped)) : loaded;

  // One request per loaded page (at most 100 ids, under the API's 500), each cached on its own.
  const summaries = useQueries({
    queries: (query.data?.pages ?? []).map((page) => ({
      ...orpc.projects.summaries.queryOptions({
        input: { ids: page.items.map((project) => project.id) },
      }),
      enabled: page.items.length > 0,
    })),
  });

  return {
    query,
    projects,
    leads,
    progressOf: new Map(
      summaries.flatMap((summary) => summary.data ?? []).map((row) => [row.id, row]),
    ),
  };
};

export type ProjectListData = ReturnType<typeof useProjectList>;
