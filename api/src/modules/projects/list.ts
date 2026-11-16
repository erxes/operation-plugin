import { PERMISSIONS } from '#/core.ts';
import {
  and,
  arrayContains,
  arrayOverlaps,
  eq,
  gte,
  ilike,
  inArray,
  notInArray,
  or,
  sql,
} from 'drizzle-orm';
import { z } from 'zod';
import { Progress } from '#/db/columns.ts';
import { projects, STATUS_TYPES, tasks, teamMembers } from '#/db/schema.ts';
import { reads } from '#/orpc.ts';
import { totals } from '#/modules/progress.ts';
import {
  afterCursor,
  contains,
  DateInput,
  decodeCursor,
  Id,
  IdList,
  orderOf,
  Page,
  PageInput,
  pageOf,
  Priority,
  type SortKey,
} from '#/modules/shared.ts';
import { Project, projectColumns } from './schemas.ts';

/** Completed share of the project's scope, in thousandths; bigint, so a large scope times 1000 can't overflow. */
const completedShare = sql`coalesce((select (${totals.totalCompletedScope})::bigint * 1000 / nullif(${totals.totalScope}, 0) from ${tasks} where ${tasks.projectId} = ${projects.id}), 0)::int`;

const STATUS: SortKey = { column: projects.status, cast: 'int' };

/** Each sort's key in its natural direction: A–Z, urgent first, soonest, least done. */
const SORTS = {
  status: STATUS,
  name: { column: sql`lower(${projects.name})` },
  // No priority (0) after low (4).
  priority: {
    column: sql`(case when ${projects.priority} = 0 then 5 else ${projects.priority} end)`,
    cast: 'int',
  },
  // Undated projects last.
  targetDate: {
    column: sql`coalesce(${projects.targetDate}, 'infinity'::timestamptz)`,
    cast: 'timestamptz',
  },
  progress: { column: completedShare, cast: 'int' },
  createdAt: { column: projects.createdAt, desc: true, cast: 'timestamptz' },
} satisfies Record<string, SortKey>;

type Sort = keyof typeof SORTS;

const TIEBREAK: SortKey[] = [
  { column: projects.createdAt, desc: true, cast: 'timestamptz' },
  { column: projects.id, desc: true },
];

const keysOf = (sort: Sort, descending: boolean, byStatus: boolean) => {
  const primary: SortKey = SORTS[sort];
  const flipped = { ...primary, desc: descending !== Boolean(primary.desc) };

  return [...(byStatus && sort !== 'status' ? [STATUS] : []), flipped, ...TIEBREAK];
};

/**
 * Projects in `sort` order (status by default: in progress first), newest
 * first among equals; `groupByStatus` keeps each status together. Without
 * `teamIds`, `mine` gives the projects of the member's teams and those they
 * lead or are in.
 */
export const list = reads(PERMISSIONS.projectView)
  .input(
    PageInput.extend({
      ids: IdList.optional(),
      search: z.string().trim().max(200).optional(),
      status: z.number().int().min(1).max(5).optional(),
      priority: Priority.optional(),
      teamIds: IdList.optional(),
      tagIds: IdList.optional(),
      leadId: Id.optional(),
      /** Led by this member or with them in it. */
      memberId: Id.optional(),
      /** A customer's or company's Projects tab: projects for any of them. */
      customerIds: IdList.optional(),
      companyIds: IdList.optional(),
      startsFrom: DateInput.optional(),
      targetFrom: DateInput.optional(),
      mine: z.boolean().optional(),
      /** Not completed or cancelled; `keepId` stays in the list, as a picker's current value. */
      active: z.boolean().optional(),
      keepId: Id.optional(),
      sort: z
        .enum(['status', 'name', 'priority', 'targetDate', 'progress', 'createdAt'])
        .optional(),
      descending: z.boolean().optional(),
      groupByStatus: z.boolean().optional(),
    }),
  )
  .output(Page(Project))
  .handler(async ({ input, context: { tx, member } }) => {
    const keys = keysOf(
      input.sort ?? 'status',
      input.descending ?? false,
      Boolean(input.groupByStatus),
    );

    const myTeams = tx
      .select({ teamId: teamMembers.teamId })
      .from(teamMembers)
      .where(eq(teamMembers.memberId, member.userId));

    const active = notInArray(projects.status, [STATUS_TYPES.completed, STATUS_TYPES.cancelled]);

    const rows = await tx
      .select({
        ...projectColumns,
        // The sort values as text: the next page's cursor.
        cursor: sql<string[]>`array[${sql.join(
          keys.map((key) => sql`(${key.column})::text`),
          sql`, `,
        )}]`,
      })
      .from(projects)
      .where(
        and(
          input.ids ? inArray(projects.id, input.ids) : undefined,
          input.search ? ilike(projects.name, contains(input.search)) : undefined,
          input.status ? eq(projects.status, input.status) : undefined,
          input.priority === undefined ? undefined : eq(projects.priority, input.priority),
          input.teamIds?.length ? arrayOverlaps(projects.teamIds, input.teamIds) : undefined,
          input.tagIds?.length ? arrayOverlaps(projects.tagIds, input.tagIds) : undefined,
          input.leadId ? eq(projects.leadId, input.leadId) : undefined,
          input.memberId
            ? or(
                eq(projects.leadId, input.memberId),
                arrayContains(projects.memberIds, [input.memberId]),
              )
            : undefined,
          input.customerIds || input.companyIds
            ? or(
                input.customerIds?.length
                  ? inArray(projects.customerId, input.customerIds)
                  : undefined,
                input.companyIds?.length
                  ? inArray(projects.companyId, input.companyIds)
                  : undefined,
                sql`false`,
              )
            : undefined,
          input.startsFrom ? gte(projects.startDate, input.startsFrom) : undefined,
          input.targetFrom ? gte(projects.targetDate, input.targetFrom) : undefined,
          input.mine && !input.teamIds?.length
            ? or(
                sql`${projects.teamIds} && array(${myTeams})`,
                eq(projects.leadId, member.userId),
                arrayContains(projects.memberIds, [member.userId]),
              )
            : undefined,
          input.active
            ? input.keepId
              ? or(active, eq(projects.id, input.keepId))
              : active
            : undefined,
          afterCursor(keys, decodeCursor(input.cursor)),
        ),
      )
      .orderBy(...orderOf(keys))
      .limit(input.limit + 1);

    const page = pageOf(rows, input.limit, (row) => row.cursor);

    return { ...page, items: page.items.map(({ cursor: _cursor, ...project }) => project) };
  });

/** How far each project got, for a list's progress column. */
export const summaries = reads(PERMISSIONS.projectView)
  .input(z.object({ ids: IdList }))
  .output(z.array(Progress.extend({ id: z.string() })))
  .handler(async ({ input, context: { tx } }) =>
    input.ids.length
      ? tx
          .select({ id: projects.id, ...totals })
          .from(projects)
          .leftJoin(tasks, eq(tasks.projectId, projects.id))
          .where(inArray(projects.id, input.ids))
          .groupBy(projects.id)
      : [],
  );
