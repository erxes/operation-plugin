import { compileFilter, FilterParam } from '@erxes/plugin-sdk/filter';
import { PERMISSIONS } from '#/core.ts';
import {
  and,
  arrayContains,
  arrayOverlaps,
  eq,
  ilike,
  inArray,
  notInArray,
  or,
  sql,
} from 'drizzle-orm';
import { z } from 'zod';
import type { Tx } from '#/db/client.ts';
import { Progress } from '#/db/columns.ts';
import { initiativeProjects } from '#/db/planning.ts';
import { PROJECT_STATUSES } from '#/db/projectStatus.ts';
import { projects, tasks, teamMembers } from '#/db/schema.ts';
import { reads } from '#/orpc.ts';
import { totals } from '#/modules/progress.ts';
import {
  afterCursor,
  contains,
  countOf,
  CountedPage,
  decodeCursor,
  Id,
  IdList,
  orderOf,
  PageInput,
  pageOf,
  type SortKey,
} from '#/modules/shared.ts';
import { PROJECT_FILTER_FIELDS } from './projectFilter.ts';
import { Project, projectColumns, ProjectStatus } from './schemas.ts';

/** Completed share of the project's scope, in thousandths; bigint, so a large scope times 1000 can't overflow. */
const completedShare = sql`coalesce((select (${totals.totalCompletedScope})::bigint * 1000 / nullif(${totals.totalScope}, 0) from ${tasks} where ${tasks.projectId} = ${projects.id}), 0)::int`;

/** In progress, paused, planned, backlog, completed, cancelled: what needs eyes first. */
const STATUS: SortKey = {
  column: sql`array_position(array[1, 6, 2, 3, 4, 5], ${projects.status})`,
  cast: 'int',
};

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

/** Which projects a list or its counts take: everything but the page and the order. */
const ProjectFilter = z.object({
  ids: IdList.optional(),
  search: z.string().trim().max(200).optional(),
  teamIds: IdList.optional(),
  /** A customer's or company's Projects tab: projects for any of them. */
  customerIds: IdList.optional(),
  companyIds: IdList.optional(),
  /** A customer's or company's Connect panel: projects not linked to them yet. */
  excludeCustomerId: Id.optional(),
  excludeCompanyId: Id.optional(),
  mine: z.boolean().optional(),
  /** Not completed or cancelled; `keepId` stays in the list, as a picker's current value. */
  active: z.boolean().optional(),
  keepId: Id.optional(),
  /** One status: a list group's projects. */
  status: ProjectStatus.optional(),
  /** An initiative's projects. */
  initiativeId: Id.optional(),
  /** The bar's rules (`ui/src/modules/projects/useProjectFields.ts`): erxes-ui's `useListFilterParams().filter`. */
  filter: FilterParam.optional(),
});

const ListInput = PageInput.extend(ProjectFilter.shape).extend({
  sort: z.enum(['status', 'name', 'priority', 'targetDate', 'progress', 'createdAt']).optional(),
  descending: z.boolean().optional(),
  groupByStatus: z.boolean().optional(),
});

/**
 * The projects a filter takes. Without `teamIds`, `mine` gives the projects of the member's
 * teams and those they lead or are in.
 */
const projectConditions = (tx: Tx, memberId: string, input: z.infer<typeof ProjectFilter>) => {
  const myTeams = tx
    .select({ teamId: teamMembers.teamId })
    .from(teamMembers)
    .where(eq(teamMembers.memberId, memberId));

  const active = notInArray(projects.status, [
    PROJECT_STATUSES.completed,
    PROJECT_STATUSES.cancelled,
  ]);

  const inInitiative = tx
    .select({ projectId: initiativeProjects.projectId })
    .from(initiativeProjects)
    .where(eq(initiativeProjects.initiativeId, input.initiativeId ?? ''));

  return and(
    input.ids ? inArray(projects.id, input.ids) : undefined,
    input.search ? ilike(projects.name, contains(input.search)) : undefined,
    input.teamIds?.length ? arrayOverlaps(projects.teamIds, input.teamIds) : undefined,
    input.customerIds || input.companyIds
      ? or(
          input.customerIds?.length ? inArray(projects.customerId, input.customerIds) : undefined,
          input.companyIds?.length ? inArray(projects.companyId, input.companyIds) : undefined,
          sql`false`,
        )
      : undefined,
    input.excludeCustomerId
      ? sql`${projects.customerId} is distinct from ${input.excludeCustomerId}`
      : undefined,
    input.excludeCompanyId
      ? sql`${projects.companyId} is distinct from ${input.excludeCompanyId}`
      : undefined,
    input.mine && !input.teamIds?.length
      ? or(
          sql`${projects.teamIds} && array(${myTeams})`,
          eq(projects.leadId, memberId),
          arrayContains(projects.memberIds, [memberId]),
        )
      : undefined,
    input.active ? (input.keepId ? or(active, eq(projects.id, input.keepId)) : active) : undefined,
    input.status === undefined ? undefined : eq(projects.status, input.status),
    input.initiativeId ? inArray(projects.id, inInitiative) : undefined,
    compileFilter(PROJECT_FILTER_FIELDS, input.filter, { me: memberId }),
  );
};

/**
 * Projects in `sort` order (status by default: in progress first), newest
 * first among equals; `groupByStatus` keeps each status together. `filter`
 * holds the list bar's rules.
 */
export const list = reads(PERMISSIONS.projectView)
  .route({
    summary:
      'List projects by ids, name search, teams, contact, mine, active, status, initiative or filter; sorted by status by default, up to 100 a page',
  })
  .input(ListInput)
  .output(CountedPage(Project))
  .handler(async ({ input, context: { tx, member } }) => {
    const keys = keysOf(
      input.sort ?? 'status',
      input.descending ?? false,
      Boolean(input.groupByStatus),
    );

    const where = projectConditions(tx, member.userId, input);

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
      .where(and(where, afterCursor(keys, decodeCursor(input.cursor))))
      .orderBy(...orderOf(keys))
      .limit(input.limit + 1);

    const page = pageOf(rows, input.limit, (row) => row.cursor);

    return {
      ...page,
      items: page.items.map(({ cursor: _cursor, ...project }) => project),
      ...(await countOf(tx, projects, where)),
    };
  });

/** How many projects a filter takes, in all and in each status: the list's groups. */
export const counts = reads(PERMISSIONS.projectView)
  .route({
    summary: 'Count the projects a filter matches, in total (capped at 10,000) and per status',
  })
  .input(ProjectFilter)
  .output(
    z.object({
      totalCount: z.number(),
      totalCapped: z.boolean(),
      statusCounts: z.array(z.object({ status: ProjectStatus, count: z.number() })),
    }),
  )
  .handler(async ({ input, context: { tx, member } }) => {
    const where = projectConditions(tx, member.userId, input);

    return {
      ...(await countOf(tx, projects, where)),
      statusCounts: await tx
        .select({ status: projects.status, count: sql<number>`count(*)::int` })
        .from(projects)
        .where(where)
        .groupBy(projects.status),
    };
  });

/** How far each project got, for a list's progress column. */
export const summaries = reads(PERMISSIONS.projectView)
  .route({
    summary:
      'Get the total, started and completed scope of each given project, for a progress column',
  })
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
