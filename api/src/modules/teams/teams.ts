import { and, arrayContains, asc, eq, exists, inArray, ne, sql } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { AUDIT, PERMISSIONS } from '#/core.ts';
import { liveSignal, recordAudit } from '#/db/core-functions.ts';
import {
  AUTO_ARCHIVE_MONTHS,
  ESTIMATE_TYPES,
  projects,
  statuses,
  STATUS_TYPES,
  tasks,
  teamMembers,
  teams,
} from '#/db/schema.ts';
import { notFound, reads, writes } from '#/orpc.ts';
import { Id, IdList, Removed, changesOf } from '#/modules/shared.ts';
import { memberProcedures } from './members.ts';
import { closeTriage, openTriage } from './triage.ts';
import {
  getTeam,
  MemberIds,
  notifyAdded,
  teamColumns as columns,
  teamMemberIds,
  withKey,
} from './service.ts';

export const DEFAULT_STATUSES = [
  { name: 'Backlog', type: STATUS_TYPES.backlog, color: '#6B7280' },
  { name: 'Todo', type: STATUS_TYPES.unstarted, color: '#3B82F6' },
  { name: 'In progress', type: STATUS_TYPES.started, color: '#F59E0B' },
  { name: 'Done', type: STATUS_TYPES.completed, color: '#10B981' },
  { name: 'Cancelled', type: STATUS_TYPES.cancelled, color: '#EF4444' },
];

/** Months after which done and cancelled tasks are archived; 0 never. */
const AutoArchiveMonths = z.literal(AUTO_ARCHIVE_MONTHS);

const Team = createSelectSchema(teams, { autoArchiveMonths: AutoArchiveMonths })
  .omit({ orgId: true })
  .extend({ key: z.string() });

const Fields = z.object({
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(5000),
  icon: z.string().trim().min(1).max(60),
  estimateType: z.number().int().min(1).max(4),
  cycleEnabled: z.boolean(),
  triageEnabled: z.boolean(),
  autoArchiveMonths: AutoArchiveMonths,
});

/**
 * Teams, oldest first. `mine`: the member's own teams; `triageEnabled`: those
 * taking triage requests; `projectId`: the project's teams.
 */
const list = reads(PERMISSIONS.teamView)
  .route({
    summary:
      "List teams oldest first; filter to the member's teams, triage-enabled, a project, or ids",
  })
  .input(
    z.object({
      mine: z.boolean().optional(),
      triageEnabled: z.boolean().optional(),
      projectId: Id.optional(),
      ids: IdList.optional(),
    }),
  )
  .output(z.array(Team))
  .handler(async ({ input, context: { tx, member } }) => {
    const project = input.projectId
      ? (
          await tx
            .select({ teamIds: projects.teamIds })
            .from(projects)
            .where(eq(projects.id, input.projectId))
        )[0]
      : undefined;

    if (input.projectId && !project) return [];

    const mine = exists(
      tx
        .select()
        .from(teamMembers)
        .where(and(eq(teamMembers.teamId, teams.id), eq(teamMembers.memberId, member.userId))),
    );

    const rows = await tx
      .select(columns)
      .from(teams)
      .where(
        and(
          input.mine ? mine : undefined,
          input.triageEnabled ? eq(teams.triageEnabled, true) : undefined,
          project ? inArray(teams.id, project.teamIds) : undefined,
          input.ids ? inArray(teams.id, input.ids) : undefined,
        ),
      )
      .orderBy(asc(teams.createdAt), asc(teams.id));

    return rows.map(withKey);
  });

const get = reads(PERMISSIONS.teamView)
  .route({ summary: 'Get one team by id, with its key and member ids' })
  .input(z.object({ id: Id }))
  .output(Team.extend(MemberIds.shape))
  .handler(async ({ input, context: { tx } }) => {
    const team = await getTeam(tx, input.id);

    return { ...withKey(team), memberIds: await teamMemberIds(tx, team.id) };
  });

/**
 * The creator joins the team, with the members given; it starts with the default statuses, named
 * as `statusNames` gives them by type (the member's language), else in English.
 */
const create = writes(PERMISSIONS.teamCreate)
  .route({
    summary:
      'Create a team with the creator, given members and default statuses; notifies added members',
  })
  .input(
    Fields.partial()
      .required({ name: true })
      .extend({
        memberIds: IdList.default([]),
        statusNames: z
          .array(
            z.object({
              type: z.number().int().min(1).max(6),
              name: z.string().trim().min(1).max(100),
            }),
          )
          .max(6)
          .default([]),
      }),
  )
  .output(Team)
  .handler(async ({ input: { memberIds, statusNames, ...fields }, context: { tx, member } }) => {
    const [team] = await tx
      .insert(teams)
      .values({ ...fields, orgId: member.orgId })
      .returning(columns);

    if (!team) throw notFound('team');

    const members = [...new Set([member.userId, ...memberIds])];

    await tx
      .insert(teamMembers)
      .values(members.map((memberId) => ({ teamId: team.id, memberId, orgId: member.orgId })));
    await tx.insert(statuses).values(
      DEFAULT_STATUSES.map((status) => ({
        ...status,
        name: statusNames.find((named) => named.type === status.type)?.name ?? status.name,
        orgId: member.orgId,
        teamId: team.id,
      })),
    );

    if (team.triageEnabled) {
      await openTriage(
        tx,
        member.orgId,
        team.id,
        statusNames.find((named) => named.type === STATUS_TYPES.triage)?.name,
      );
    }

    await notifyAdded(
      tx,
      member,
      team,
      members.filter((id) => id !== member.userId),
    );
    await liveSignal(tx, member.orgId, 'teams');

    return withKey(team);
  });

const update = writes(PERMISSIONS.teamUpdate)
  .route({
    summary:
      "Update a team's name, icon, estimates, cycles or triage; triage on adds its Triage status, off moves waiting requests to the backlog; estimates off clears tasks' points",
  })
  .input(Fields.partial().extend({ id: Id }))
  .output(Team)
  .handler(async ({ input: { id, ...fields }, context: { tx, member } }) => {
    const before = await getTeam(tx, id);

    const [team] = await tx
      .update(teams)
      .set(changesOf(fields))
      .where(eq(teams.id, id))
      .returning(columns);

    if (fields.triageEnabled === true) await openTriage(tx, member.orgId, id);

    if (fields.triageEnabled === false) await closeTriage(tx, member, id);

    // Estimates switched off: the team's tasks lose theirs.
    if (
      fields.estimateType === ESTIMATE_TYPES.notInUse &&
      before.estimateType !== ESTIMATE_TYPES.notInUse
    ) {
      await tx.update(tasks).set({ estimatePoint: null }).where(eq(tasks.teamId, id));
    }

    await liveSignal(tx, member.orgId, 'teams');

    return withKey(team ?? before);
  });

/** Deletes the team with its statuses, cycles, tasks and templates. */
const remove = writes(PERMISSIONS.teamRemove)
  .route({
    summary: 'Delete a team for good with its statuses, cycles, tasks and own projects; audited',
  })
  .input(z.object({ id: Id }))
  .output(Removed)
  .handler(async ({ input, context: { tx, member } }) => {
    const team = await getTeam(tx, input.id);
    // A project of this team only goes with it; projects of several teams drop it.
    const onlyThisTeam = sql`${projects.teamIds} = array[${input.id}]::text[]`;

    // Other teams' sub-tasks of this team's tasks stay, as top-level tasks.
    await tx
      .update(tasks)
      .set({ parentId: null })
      .where(
        and(
          ne(tasks.teamId, input.id),
          inArray(
            tasks.parentId,
            tx.select({ id: tasks.id }).from(tasks).where(eq(tasks.teamId, input.id)),
          ),
        ),
      );
    await tx.delete(teams).where(eq(teams.id, input.id));
    await tx.delete(projects).where(onlyThisTeam);
    await tx
      .update(projects)
      .set({ teamIds: sql`array_remove(${projects.teamIds}, ${input.id})` })
      .where(arrayContains(projects.teamIds, [input.id]));
    await recordAudit(tx, member, AUDIT.teamRemoved, {
      type: 'team',
      id: team.id,
      label: team.name,
    });
    await liveSignal(tx, member.orgId, 'teams', 'tasks', 'projects');

    return { id: input.id };
  });

export const teamProcedures = {
  list,
  get,
  create,
  update,
  remove,
  ...memberProcedures,
};
