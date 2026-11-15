import { type inferParserType, type Options, useQueryStates } from 'nuqs';
import { z } from 'zod';
import { fits } from '../lib/query.ts';
import type { TaskFilter } from '../lib/types.ts';

// The list's filters and sort live in the address, so a link reproduces the
// view and the back button undoes a filter.

/** A real calendar day: `2026-02-30` and `2026-99-99` match the pattern but aren't. */
const isDay = (day: string) => {
  const [year = 0, month = 0, date = 0] = day.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, date));

  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === date
  );
};

const Day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(isDay);

const PARSERS = {
  q: fits(z.string().max(200)),
  status: fits(z.coerce.number().int().min(1).max(5)),
  priority: fits(z.coerce.number().int().min(0).max(4)),
  assignee: fits(z.string().max(64)),
  creator: fits(z.string().max(64)),
  project: fits(z.string().max(64)),
  milestone: fits(z.string().max(64)),
  cycle: fits(z.enum(['current', 'previous', 'upcoming', 'none'])),
  /** Tag ids, comma separated. */
  tags: fits(z.string().max(2000)),
  dueFrom: fits(Day),
  dueTo: fits(Day),
  sort: fits(z.enum(['status', 'updated', 'created'])),
  /** On "My tasks": the ones assigned to me, or the ones I created. */
  who: fits(z.enum(['assigned', 'created'])),
};

/** Each key's value, or null when the address hasn't one. */
export type TaskSearch = inferParserType<typeof PARSERS>;

export type TaskSearchKey = keyof TaskSearch;

/** The keys a member sets as filters; `sort`, `who` and the search aren't counted. */
const FILTER_KEYS = [
  'status',
  'priority',
  'assignee',
  'creator',
  'project',
  'milestone',
  'cycle',
  'tags',
  'dueFrom',
  'dueTo',
] as const satisfies TaskSearchKey[];

/** The address's filters. A filter change adds a history entry, so the back button undoes it. */
export const useTaskSearch = () => {
  const [search, setQueries] = useQueryStates(PARSERS, { history: 'push' });

  const current: Record<string, unknown> = search;

  /** Null clears a key; a key left out stays as it is. */
  const set = (values: Partial<TaskSearch>, options?: Options) => {
    const changes = Object.entries(values).some(
      ([key, value]) => value !== undefined && value !== current[key],
    );

    if (changes) void setQueries(values, options);
  };

  return [search, set] as const;
};

export type SetTaskSearch = ReturnType<typeof useTaskSearch>[1];

/** Whether the member narrowed the list: a search, or a filter the page doesn't fix. */
export const isFiltered = (search: TaskSearch, fixed: TaskSearchKey[]) =>
  Boolean(search.q) || FILTER_KEYS.some((key) => !fixed.includes(key) && search[key] !== null);

/** Every filter and the search off; sort and "My tasks" scope stay. */
export const clearedSearch = Object.fromEntries(
  [...FILTER_KEYS, 'q'].map((key) => [key, null]),
) satisfies Partial<Record<TaskSearchKey, null>>;

export const tagList = (tags: string | null) => (tags ? tags.split(',').filter(Boolean) : []);

const startOf = (day: string) => new Date(`${day}T00:00:00`);

const endOf = (day: string) => new Date(`${day}T23:59:59.999`);

/** What the address asks the API for, before the page's fixed filters. */
export const filterOf = (search: TaskSearch, me: string | undefined): TaskFilter => {
  const tagIds = tagList(search.tags);

  // A range typed backwards in the address means the same days; ISO days compare as text.
  const [dueFrom, dueTo] =
    search.dueFrom && search.dueTo && search.dueFrom > search.dueTo
      ? [search.dueTo, search.dueFrom]
      : [search.dueFrom, search.dueTo];

  return {
    search: search.q || undefined,
    statusType: search.status ?? undefined,
    priority: search.priority ?? undefined,
    assigneeId: search.assignee ?? undefined,
    createdBy: search.creator ?? (search.who === 'created' ? me : undefined),
    projectId: search.project ?? undefined,
    milestoneId: (search.project && search.milestone) || undefined,
    cycle: search.cycle ?? undefined,
    tagIds: tagIds.length ? tagIds : undefined,
    targetDate:
      dueFrom || dueTo
        ? {
            from: dueFrom ? startOf(dueFrom) : undefined,
            to: dueTo ? endOf(dueTo) : undefined,
          }
        : undefined,
    sort: search.sort ?? 'status',
  };
};

/** `2026-11-14` in the viewer's time zone. */
export const dayOf = (date: Date) =>
  [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
