import { useInfiniteQuery, useQueries } from '@tanstack/react-query';
import { type Options, useQueryStates } from 'nuqs';
import { useEffect } from 'react';
import { z } from 'zod';
import { memberName, useMembers } from '../lib/members.ts';
import { fits } from '../lib/query.ts';
import type { ProjectSummary } from '../lib/types.ts';
import { orpc } from '../orpc.ts';

/** The columns a list sorts by; the API sorts all but the lead, whose names are core's. */
export const SORTS = ['name', 'status', 'priority', 'lead', 'targetDate', 'progress'] as const;

export type Sort = (typeof SORTS)[number];

// The filters, sort and grouping live in the address, so a link keeps the view.
const PARSERS = {
  q: fits(z.string().max(200)),
  status: fits(z.coerce.number().int().min(1).max(5)),
  sort: fits(z.enum(SORTS)),
  desc: fits(z.enum(['1'])),
  group: fits(z.enum(['status'])),
};

export const useProjectView = () => {
  const [view, setView] = useQueryStates(PARSERS);

  /** Null clears a key; a key left out stays as it is. */
  const set = (values: Partial<typeof view>, options?: Options) => {
    void setView(values, options);
  };

  return {
    search: view.q ?? '',
    status: view.status ?? undefined,
    sort: view.sort ?? 'status',
    descending: view.desc === '1',
    grouped: view.group === 'status',
    set,
  };
};

export type ProjectView = ReturnType<typeof useProjectView>;

const byLead = (names: Map<string, string>, descending: boolean, grouped: boolean) => {
  const sign = descending ? -1 : 1;
  const name = (project: ProjectSummary) => (project.leadId ? names.get(project.leadId) : '') ?? '';

  return (a: ProjectSummary, b: ProjectSummary) =>
    (grouped ? a.status - b.status : 0) ||
    // Projects without a lead go last either way.
    Number(!a.leadId) - Number(!b.leadId) ||
    sign * name(a).localeCompare(name(b));
};

/**
 * The projects in the view's order, with each one's progress. Sorting by
 * lead loads every page, then orders them by the lead's name here.
 */
export const useProjectList = (teamId: string | undefined, view: ProjectView) => {
  const byName = view.sort === 'lead';

  const query = useInfiniteQuery(
    orpc.projects.list.infiniteOptions({
      input: (cursor: string | undefined) => ({
        cursor,
        limit: byName ? 100 : 50,
        search: view.search || undefined,
        status: view.status,
        teamIds: teamId ? [teamId] : undefined,
        sort: view.sort === 'lead' ? 'name' : view.sort,
        descending: byName ? undefined : view.descending,
        groupByStatus: view.grouped || undefined,
      }),
      initialPageParam: undefined,
      getNextPageParam: (page) => page.nextCursor ?? undefined,
    }),
  );

  const { hasNextPage, isFetchingNextPage, fetchNextPage } = query;

  useEffect(() => {
    if (byName && hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [byName, hasNextPage, isFetchingNextPage, fetchNextPage]);

  const loaded = query.data?.pages.flatMap((page) => page.items) ?? [];
  const leads = useMembers(loaded.map((project) => project.leadId));
  const names = new Map([...leads].map(([id, member]) => [id, memberName(member)]));

  const projects = byName ? loaded.toSorted(byLead(names, view.descending, view.grouped)) : loaded;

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
