import { type AnyColumn, and, eq, getTableColumns, isNull, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { PERMISSIONS } from '#/core.ts';
import type { Tx } from '#/db/client.ts';
import { statuses, tasks } from '#/db/schema.ts';
import { reads } from '#/orpc.ts';
import {
  afterCursor,
  countOf,
  CountedPage,
  decodeCursor,
  orderOf,
  PageInput,
  pageOf,
  type SortKey,
} from '#/modules/shared.ts';
import { Task } from './schemas.ts';
import { type Inbox, TaskFilter, taskConditions } from './tasks.ts';

const { orgId, ...columns } = getTableColumns(tasks);

/**
 * What a list or board groups by: a team's statuses, status types across teams, or a property.
 * `status` and `statusType` never leave a task out; the others group the tasks without one
 * under null.
 */
export const GROUP_BYS = [
  'status',
  'statusType',
  'assignee',
  'priority',
  'project',
  'cycle',
] as const;

const GroupBy = z.enum(GROUP_BYS);

const GROUP_COLUMNS = {
  status: sql<string>`${tasks.statusId}`,
  statusType: sql<string>`${tasks.statusType}::text`,
  assignee: sql<string | null>`${tasks.assigneeId}`,
  priority: sql<string>`${tasks.priority}::text`,
  project: sql<string | null>`${tasks.projectId}`,
  cycle: sql<string | null>`${tasks.cycleId}`,
} satisfies Record<z.infer<typeof GroupBy>, SQL<string | null>>;

/** The tasks in one group: its value, or none for null. */
const inGroup = (by: z.infer<typeof GroupBy> | undefined, value: string | null | undefined) =>
  by === undefined || value === undefined
    ? undefined
    : value === null
      ? isNull(GROUP_COLUMNS[by])
      : eq(GROUP_COLUMNS[by], value);

/** Urgent first and no priority last, as Linear orders them. */
const priorityRank = sql<number>`case when ${tasks.priority} = 0 then 5 else ${tasks.priority} end`;

const newest = (column: AnyColumn): SortKey[] => [
  { column, desc: true, cast: 'timestamptz' },
  { column: tasks.id, desc: true },
];

/**
 * `status`: status type (in progress, to do, backlog, done, cancelled), then the team's status
 * order. `priority`: urgent first. Both then last updated first. `manual`: the order members
 * drag tasks into (`order.ts`).
 */
const SORTS = {
  status: [
    { column: tasks.statusType },
    { column: sql`${statuses.order}`, cast: 'int' },
    { column: sql`lower(${statuses.name})` },
    ...newest(tasks.updatedAt),
  ],
  priority: [{ column: priorityRank, cast: 'int' }, ...newest(tasks.updatedAt)],
  manual: [{ column: tasks.sortOrder }, { column: tasks.id }],
  updated: newest(tasks.updatedAt),
  created: newest(tasks.createdAt),
} satisfies Record<string, SortKey[]>;

export const SORT_KEYS = ['status', 'priority', 'manual', 'updated', 'created'] as const;

type Row = {
  task: Omit<typeof tasks.$inferSelect, 'orgId'>;
  statusOrder: number;
  statusName: string;
};

/** A row's values for its sort's keys: the next page's cursor. */
const cursorOf = (sort: (typeof SORT_KEYS)[number], { task, statusOrder, statusName }: Row) => {
  const updated = [task.updatedAt.toISOString(), task.id];

  if (sort === 'status') return [task.statusType, statusOrder, statusName, ...updated];

  if (sort === 'priority') return [task.priority === 0 ? 5 : task.priority, ...updated];

  if (sort === 'manual') return [task.sortOrder, task.id];

  return sort === 'updated' ? updated : [task.createdAt.toISOString(), task.id];
};

const GroupValue = z.string().max(100).nullable();

/** One list group or board column: a group's value and, inside it, a sub-group's. */
const GroupInput = z.object({
  groupBy: GroupBy.optional(),
  groupValue: GroupValue.optional(),
  subGroupBy: GroupBy.optional(),
  subGroupValue: GroupValue.optional(),
});

const ListInput = TaskFilter.extend(PageInput.shape)
  .extend(GroupInput.shape)
  .extend({ sort: z.enum(SORT_KEYS).default('status') });

/** A page of the tasks `input` asks for; `inbox` lists requests in triage instead. */
export const listTasks = async (
  tx: Tx,
  userId: string,
  input: z.infer<typeof ListInput>,
  inbox?: Inbox,
) => {
  const keys = SORTS[input.sort];

  const where = and(
    taskConditions(userId, input, inbox),
    inGroup(input.groupBy, input.groupValue),
    inGroup(input.subGroupBy, input.subGroupValue),
  );

  const rows = await tx
    .select({
      task: columns,
      statusOrder: statuses.order,
      statusName: sql<string>`lower(${statuses.name})`,
    })
    .from(tasks)
    .innerJoin(statuses, eq(statuses.id, tasks.statusId))
    .where(and(where, afterCursor(keys, decodeCursor(input.cursor))))
    .orderBy(...orderOf(keys))
    .limit(input.limit + 1);

  const page = pageOf(rows, input.limit, (row) => cursorOf(input.sort, row));

  return {
    items: page.items.map((row) => row.task),
    nextCursor: page.nextCursor,
    ...(await countOf(tx, tasks, where)),
  };
};

const list = reads(PERMISSIONS.taskView)
  .route({
    summary:
      'List tasks by team, project, cycle, mine, contact, filter or search, narrowed to a group; sort by status, priority, manual order, updated or created; 100 a page max',
  })
  .input(ListInput)
  .output(CountedPage(Task))
  .handler(({ input, context: { tx, member } }) => listTasks(tx, member.userId, input));

/** How many tasks match, and how many in each group (and sub-group): the lists' headers. */
const counts = reads(PERMISSIONS.taskView)
  .route({
    summary:
      'Count the tasks a filter matches, in total (capped at 10,000) and per group and sub-group',
  })
  .input(TaskFilter.extend({ groupBy: GroupBy.default('status'), subGroupBy: GroupBy.optional() }))
  .output(
    z.object({
      totalCount: z.number(),
      totalCapped: z.boolean(),
      groupCounts: z.array(
        z.object({
          value: z.string().nullable(),
          subValue: z.string().nullable(),
          count: z.number(),
        }),
      ),
    }),
  )
  .handler(async ({ input, context: { tx, member } }) => {
    const where = taskConditions(member.userId, input);
    const value = GROUP_COLUMNS[input.groupBy];
    const subValue = input.subGroupBy ? GROUP_COLUMNS[input.subGroupBy] : sql<null>`null::text`;

    return {
      ...(await countOf(tx, tasks, where)),
      groupCounts: await tx
        .select({ value, subValue, count: sql<number>`count(*)::int` })
        .from(tasks)
        .where(where)
        .groupBy(value, subValue),
    };
  });

export const listProcedures = { list, counts };
