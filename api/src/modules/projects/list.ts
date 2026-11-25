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
import { Progress } from '#/db/columns.ts';
import { projects, STATUS_TYPES, tasks, teamMembers } from '#/db/schema.ts';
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

const ListInput = PageInput.extend({
  ids: IdList.optional(),
  search: z.string().trim().max(200).optional(),
  teamIds: IdList.optional(),
  /** A customer's or company's Projects tab: projects for any of them. */
  customerIds: IdList.optional(),
  companyIds: IdList.optional(),
  mine: z.boolean().optional(),
  /** Not completed or cancelled; `keepId` stays in the list, as a picker's current value. */
  active: z.boolean().optional(),
  keepId: Id.optional(),
  /** The bar's rules (`ui/src/modules/projects/useProjectFields.ts`): erxes-ui's `useListFilterParams().filter`. */
  filter: FilterParam.optional(),
  sort: z.enum(['status', 'name', 'priority', 'targetDate', 'progress', 'createdAt']).optional(),
  descending: z.boolean().optional(),
  groupByStatus: z.boolean().optional(),
});

/**
 * Projects in `sort` order (status by default: in progress first), newest
 * first among equals; `groupByStatus` keeps each status together. `filter`
 * holds the list bar's rules. Without `teamIds`, `mine` gives the projects of
 * the member's teams and those they lead or are in.
 */
export const list = reads(PERMISSIONS.projectView)
  .route({
    summary:
      'List projects by ids, name search, teams, contact, mine, active or filter; sorted by status by default, up to 100 a page',
  })
  .input(ListInput)
  .output(CountedPage(Project))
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

    const where = and(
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
      compileFilter(PROJECT_FILTER_FIELDS, input.filter, { me: member.userId }),
    );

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
