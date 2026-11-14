import { useMultiQueryState } from 'erxes-ui';
import { z } from 'zod';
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

const SCHEMAS = {
  q: z.string().max(200),
  status: z.number().int().min(1).max(5),
  priority: z.number().int().min(0).max(4),
  assignee: z.string().max(64),
  creator: z.string().max(64),
  project: z.string().max(64),
  milestone: z.string().max(64),
  cycle: z.enum(['current', 'previous', 'upcoming', 'none']),
  /** Tag ids, comma separated. */
  tags: z.string().max(2000),
  dueFrom: Day,
  dueTo: Day,
  sort: z.enum(['status', 'updated', 'created']),
  /** On "My tasks": the ones assigned to me, or the ones I created. */
  who: z.enum(['assigned', 'created']),
};

export type TaskSearch = { [K in keyof typeof SCHEMAS]?: z.output<(typeof SCHEMAS)[K]> };

export type TaskSearchKey = keyof TaskSearch;

/** The keys a member sets as filters; `sort`, `who` and the search aren't counted. */
export const FILTER_KEYS = [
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

/**
 * The address's filters. erxes-ui replaces the history entry by default; here
 * a filter change adds one, so the back button undoes it.
 */
export const useTaskSearch = () => {
  const [search, setQueries] = useMultiQueryState(SCHEMAS);

  const current: Record<string, unknown> = search;

  const set: typeof setQueries = (values, options) => {
    const changes = Object.entries(values).some(
      ([key, value]) => value !== undefined && value !== (current[key] ?? null),
    );

    if (changes) setQueries(values, { replace: false, ...options });
  };

  return [search, set] as const;
};

export type SetTaskSearch = ReturnType<typeof useTaskSearch>[1];

export const tagList = (tags: string | undefined) => (tags ? tags.split(',').filter(Boolean) : []);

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
    statusType: search.status,
    priority: search.priority,
    assigneeId: search.assignee,
    createdBy: search.creator ?? (search.who === 'created' ? me : undefined),
    projectId: search.project,
    milestoneId: search.project ? search.milestone : undefined,
    cycle: search.cycle,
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
