import type { TListDisplay } from 'erxes-ui';
import type { GroupBy } from './useTasks.ts';
import { type GROUPINGS, type ORDERS, useTaskSearch } from './useTaskSearch.ts';

export type Grouping = (typeof GROUPINGS)[number];

export type Order = (typeof ORDERS)[number];

export type Display = TListDisplay | 'timeline';

/**
 * How the page groups and orders its tasks, and their setters. A list groups by status and a
 * board's columns are statuses until another grouping is picked; a board always has columns, and
 * only a list has sub-groups. A table is one list, newest first; the others put urgent first.
 * Picking a default clears the address's key.
 */
export const useTaskView = (display: Display) => {
  const [search, set] = useTaskSearch();
  const groupDefault: Grouping = display === 'table' ? 'none' : 'status';
  const sortDefault: Order = display === 'table' ? 'created' : 'priority';

  const picked =
    display === 'table' || display === 'timeline' ? 'none' : (search.group ?? 'status');

  const group = display === 'board' && picked === 'none' ? 'status' : picked;

  const sub =
    display === 'list' && group !== 'none' && search.sub !== group
      ? (search.sub ?? 'none')
      : 'none';

  return {
    group,
    sub,
    sort: search.sort ?? sortDefault,
    setGroup: (next: Grouping) =>
      void set({
        group: next === groupDefault ? null : next,
        ...(next === search.sub && { sub: null }),
      }),
    setSub: (next: Grouping) => void set({ sub: next === 'none' ? null : next }),
    setSort: (next: Order) => void set({ sort: next === sortDefault ? null : next }),
  };
};

/** A grouping as the API takes it: a team's statuses, or status types across teams. */
export const groupByOf = (grouping: Grouping, teamId: string | undefined): GroupBy | undefined => {
  if (grouping === 'none') return undefined;

  if (grouping === 'status') return teamId ? 'status' : 'statusType';

  return grouping;
};
