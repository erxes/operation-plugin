import type { ConditionGroup, ConditionRule } from '@erxes/core-contract';
import {
  compileColumn,
  compileGroup,
  type FilterColumn,
  type FilterFields,
  invalidFilter,
  list,
} from '@erxes/plugin-sdk/filter';
import { and, eq, isNotNull, isNull, not, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { orgDay } from '#/db/orgDay.ts';
import { cycles, STATUS_TYPES, tasks } from '#/db/schema.ts';

/** Who is asking (`me` in a member rule) and the page's team (a cycle window is that team's). */
type RuleContext = { userId: string; teamId: string | undefined };

/**
 * What the tasks list's bar can filter by (`ui/src/modules/tasks/useTaskFields.tsx`), compiled by core's
 * `compileFilter`. Status types and priorities are numbers the bar picks as text.
 */
const FIELDS = new Map<string, FilterColumn>(
  Object.entries({
    'subject.name': { type: 'text', expr: tasks.name },
    'subject.statusType': { type: 'select', expr: sql`${tasks.statusType}::text` },
    'subject.priority': { type: 'select', expr: sql`${tasks.priority}::text` },
    'subject.assigneeId': { type: 'member', expr: tasks.assigneeId },
    'subject.createdBy': { type: 'member', expr: tasks.createdBy },
    'subject.customerId': { type: 'customer', expr: tasks.customerId },
    'subject.companyId': { type: 'company', expr: tasks.companyId },
    'subject.projectId': { type: 'select', expr: tasks.projectId },
    'subject.milestoneId': { type: 'select', expr: tasks.milestoneId },
    'subject.tagIds': { type: 'tags', expr: tasks.tagIds },
    'subject.estimatePoint': { type: 'number', expr: tasks.estimatePoint },
    'subject.startDate': { type: 'date', expr: orgDay(tasks.startDate), dateOnly: true },
    'subject.targetDate': { type: 'date', expr: orgDay(tasks.targetDate), dateOnly: true },
    'subject.createdAt': { type: 'date', expr: orgDay(tasks.createdAt), dateOnly: true },
    'subject.updatedAt': { type: 'date', expr: orgDay(tasks.updatedAt), dateOnly: true },
    'subject.completedAt': {
      type: 'date',
      expr: orgDay(
        sql`case when ${tasks.statusType} = ${STATUS_TYPES.completed} then ${tasks.statusChangedAt} end`,
      ),
      dateOnly: true,
    },
  } satisfies FilterFields),
);

const CYCLE_WINDOWS = ['none', 'current', 'previous', 'upcoming', 'anyPast', 'anyFuture'] as const;

type CycleWindow = (typeof CYCLE_WINDOWS)[number];

/**
 * By the cycles' state, which the daily check keeps by calendar days in the organisation's time
 * zone: the active cycle is current through its last day.
 */
const cycleWindow = (window: CycleWindow, teamId: string | undefined) => {
  if (window === 'none') return isNull(tasks.cycleId);

  const team = teamId ? eq(cycles.teamId, teamId) : undefined;
  const upcoming = and(eq(cycles.isActive, false), eq(cycles.isCompleted, false));

  if (window === 'previous' || window === 'upcoming') {
    // Each team's latest ended, or next starting, cycle.
    const latest = sql`(select distinct on (${cycles.teamId}) ${cycles.id} from ${cycles}
      where ${and(team, window === 'previous' ? eq(cycles.isCompleted, true) : upcoming)}
      order by ${cycles.teamId}, ${window === 'previous' ? sql`${cycles.endDate} desc` : sql`${cycles.startDate} asc`})`;

    return sql`${tasks.cycleId} in ${latest}`;
  }

  const when = {
    current: eq(cycles.isActive, true),
    anyPast: eq(cycles.isCompleted, true),
    anyFuture: upcoming,
  }[window];

  return sql`${tasks.cycleId} in (select ${cycles.id} from ${cycles} where ${and(team, when)})`;
};

const Windows = z.array(z.enum(CYCLE_WINDOWS)).min(1);

/** In any of the cycle windows (the current cycle, no cycle …), or in none of them. */
const inCycle = (rule: ConditionRule, teamId: string | undefined) => {
  if (rule.op === 'exists') return isNotNull(tasks.cycleId);

  if (rule.op === 'not_exists') return isNull(tasks.cycleId);

  const values = rule.op === 'in' || rule.op === 'not_in' ? list(rule.value) : [rule.value];
  const windows = Windows.safeParse(values).data;

  if (!windows) {
    throw invalidFilter('“Cycle” takes current, previous, upcoming, any past, any future or none');
  }

  const any = or(...windows.map((window) => cycleWindow(window, teamId))) ?? sql`false`;

  if (rule.op === 'in' || rule.op === 'eq') return any;

  // A task without a cycle is in none of them: `in` on its null cycle answers null, not false.
  if (rule.op === 'not_in' || rule.op === 'neq') return not(sql`coalesce(${any}, false)`);

  throw invalidFilter(`“Cycle” can't use “${rule.op}”`);
};

/** The bar's rules as SQL: all of them, or any (a group from the advanced filter). */
export const filterSql = (group: ConditionGroup, { userId, teamId }: RuleContext) =>
  compileGroup(group, (rule) => {
    if (rule.path === 'subject.cycle') return inCycle(rule, teamId);

    const field = FIELDS.get(rule.path);

    if (!field) throw invalidFilter(`Unknown field: ${rule.path}`);

    return compileColumn(field, rule.path, rule, { me: userId });
  });
