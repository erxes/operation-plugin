import {
  type cycles,
  DEFAULT_STATUSES,
  ESTIMATE_TYPES,
  type milestones,
  type projects,
  STATUS_TYPES,
  type statuses,
  type tasks,
  type teamMembers,
  type teams,
  type templates,
  type triages,
} from '../api/src/db/schema.ts';
import { CycleStatistics } from '../api/src/db/columns.ts';
import { taskDescription } from './description.ts';
import type {
  OldCycle,
  OldMilestone,
  OldProject,
  OldStatus,
  OldTask,
  OldTeam,
  OldTeamMember,
  OldTemplate,
  OldTriage,
} from './documents.ts';
import { idTime } from './documents.ts';
import type { Target } from './target.ts';

// erxes 3.x Operation documents → this plugin's rows. The old plugin had the same model, so
// most fields copy over; references are checked against what the tables hold.

/** What `officenext_import.id_map` resolves: core records that merged into another on import. */
export type Kind = 'user' | 'customer' | 'company' | 'field';

export interface Context {
  orgId: string;
  target: Target;
  /** The id an old core record has now (`id_map`), or the same id. */
  idOf: (kind: Kind, id: string) => string;
  /** The Operation tag an old tag or pipeline label became, or `null` when it has none. */
  tagOf: (id: string) => string | null;
}

/** A converted row and the old values it had no place for; or why the document is skipped. */
export type Converted<R> = { row: R; dropped: string[] } | { skip: string };

const VALID_TYPES = new Set<number>([1, 2, 3, 4, 5]);

const HEX = /^#[0-9a-f]{6}$/i;

/** Status colour: the old one when it's `#rrggbb`, else the colour a new team's status of that type gets. */
export const statusColor = (color: string | null, type: number) =>
  color && HEX.test(color)
    ? color
    : (DEFAULT_STATUSES.find((status) => status.type === type)?.color ?? '#6B7280');

export const one = (ctx: Context, kind: Kind, id: string | null) =>
  id ? ctx.idOf(kind, id) : null;

const many = (ctx: Context, kind: Kind, ids: string[]) => [
  ...new Set(ids.map((id) => ctx.idOf(kind, id))),
];

/** Tag ids as Operation tags; ids with no Operation tag are reported. */
export const tagIdsOf = (ctx: Context, ids: string[], dropped: string[]) => {
  const found = ids.map((id) => ctx.tagOf(id));

  if (found.includes(null)) dropped.push('tagIds: a tag that is not an Operation tag');

  return [...new Set(found.filter((id) => id !== null))];
};

/** Creation and update times: a missing creation time falls back to the ObjectId's. */
export const times = (doc: { id: string; createdAt: Date | null; updatedAt: Date | null }) => {
  const createdAt = doc.createdAt ?? idTime(doc.id) ?? undefined;

  return { createdAt, updatedAt: doc.updatedAt ?? createdAt };
};

const priorityOf = (priority: number | null | undefined, dropped: string[]) => {
  if (priority === null || priority === undefined) return 0;

  if (priority >= 0 && priority <= 4) return priority;
  dropped.push('priority: not 0–4, now none');

  return 0;
};

export const convertTeam = (doc: OldTeam, ctx: Context): Converted<typeof teams.$inferInsert> => {
  if (!doc.name) return { skip: 'no name' };

  const dropped: string[] = [];
  const estimate = doc.estimateType ?? ESTIMATE_TYPES.notInUse;

  if (estimate < 1 || estimate > 4) dropped.push('estimateType: not 1–4, now not in use');

  return {
    row: {
      id: doc.id,
      orgId: ctx.orgId,
      name: doc.name,
      description: doc.description ?? '',
      icon: doc.icon ?? undefined,
      estimateType: estimate >= 1 && estimate <= 4 ? estimate : ESTIMATE_TYPES.notInUse,
      cycleEnabled: doc.cycleEnabled ?? false,
      triageEnabled: doc.triageEnabled ?? false,
      ...times(doc),
    },
    dropped,
  };
};

export const convertTeamMember = (
  doc: Pick<OldTeamMember, 'id' | 'teamId' | 'memberId' | 'role'>,
  ctx: Context,
): Converted<typeof teamMembers.$inferInsert> => {
  if (!doc.teamId || !ctx.target.teams.has(doc.teamId)) return { skip: 'team not found' };

  if (!doc.memberId) return { skip: 'no member' };

  const memberId = ctx.idOf('user', doc.memberId);

  const dropped =
    doc.role && doc.role !== 'member' ? [`role ${doc.role}: team members have no role`] : [];

  return { row: { teamId: doc.teamId, memberId, orgId: ctx.orgId }, dropped };
};

export const convertStatus = (
  doc: OldStatus,
  ctx: Context,
): Converted<typeof statuses.$inferInsert> => {
  if (!doc.teamId || !ctx.target.teams.has(doc.teamId)) return { skip: 'team not found' };

  if (!doc.type || !VALID_TYPES.has(doc.type)) return { skip: 'status type: not 1–5' };

  return {
    row: {
      id: doc.id,
      orgId: ctx.orgId,
      teamId: doc.teamId,
      name: doc.name ?? 'Status',
      description: doc.description ?? '',
      color: statusColor(doc.color, doc.type),
      type: doc.type,
      order: Math.round(doc.order ?? 0),
      ...times(doc),
    },
    dropped: doc.name ? [] : ['name: empty'],
  };
};

export const convertProject = (
  doc: OldProject,
  ctx: Context,
): Converted<typeof projects.$inferInsert> => {
  if (!doc.name) return { skip: 'no name' };

  const teamIds = doc.teamIds.filter((id) => ctx.target.teams.has(id));

  if (teamIds.length === 0) return { skip: 'none of its teams was found' };

  const dropped: string[] = [];

  if (teamIds.length < doc.teamIds.length) dropped.push('teamIds: a team that was not found');

  const status = doc.status && VALID_TYPES.has(doc.status) ? doc.status : STATUS_TYPES.backlog;

  if (doc.status !== null && doc.status !== undefined && status !== doc.status) {
    dropped.push('status: not 1–5, now backlog');
  }

  return {
    row: {
      id: doc.id,
      orgId: ctx.orgId,
      name: doc.name,
      description: taskDescription(doc.description, { url: null, repo: null, number: null }),
      icon: doc.icon,
      status,
      priority: priorityOf(doc.priority, dropped),
      teamIds,
      tagIds: tagIdsOf(ctx, doc.tagIds, dropped),
      leadId: one(ctx, 'user', doc.leadId),
      memberIds: many(ctx, 'user', doc.memberIds),
      customerId: one(ctx, 'customer', doc.customerId),
      companyId: one(ctx, 'company', doc.companyId),
      startDate: doc.startDate,
      targetDate: doc.targetDate,
      convertedFromId: doc.convertedFromId,
      createdBy: one(ctx, 'user', doc.createdBy),
      ...times(doc),
    },
    dropped,
  };
};

export const convertMilestone = (
  doc: OldMilestone,
  ctx: Context,
): Converted<typeof milestones.$inferInsert> => {
  if (!doc.projectId || !ctx.target.projects.has(doc.projectId)) {
    return { skip: 'project not found' };
  }

  if (!doc.name) return { skip: 'no name' };

  return {
    row: {
      id: doc.id,
      orgId: ctx.orgId,
      projectId: doc.projectId,
      name: doc.name,
      description: doc.description,
      targetDate: doc.targetDate,
      createdBy: one(ctx, 'user', doc.createdBy),
      ...times(doc),
    },
    dropped: [],
  };
};

/**
 * The old cycle report: the chart sat under `chartData`, and ids could be ObjectIds. Returns
 * `null` when it doesn't read as the new report.
 */
const cycleStatistics = (statistics: unknown) => {
  if (statistics === null || statistics === undefined || typeof statistics !== 'object')
    return null;

  const parsed = CycleStatistics.safeParse(
    JSON.parse(
      JSON.stringify({
        ...statistics,
        chart: 'chartData' in statistics ? statistics.chartData : undefined,
      }),
    ),
  );

  return parsed.success ? parsed.data : null;
};

export const convertCycle = (
  doc: OldCycle,
  ctx: Context,
): Converted<typeof cycles.$inferInsert> => {
  if (!doc.teamId || !ctx.target.teams.has(doc.teamId)) return { skip: 'team not found' };

  if (!doc.startDate || !doc.endDate) return { skip: 'no start or end date' };

  if (doc.startDate > doc.endDate) return { skip: 'ends before it starts' };

  const dropped: string[] = [];
  const number = ctx.target.cycleNumbers.claim(doc.teamId, doc.number);

  if (number !== doc.number) dropped.push('number: missing or taken in the team, renumbered');

  const active = Boolean(doc.isActive) && !ctx.target.activeCycleTeams.has(doc.teamId);

  if (doc.isActive && !active) dropped.push('isActive: the team already has an active cycle');

  if (active) ctx.target.activeCycleTeams.add(doc.teamId);

  const statistics = cycleStatistics(doc.statistics);

  if (doc.statistics && !statistics) dropped.push('statistics: not the cycle report shape');

  return {
    row: {
      id: doc.id,
      orgId: ctx.orgId,
      teamId: doc.teamId,
      number,
      name: doc.name,
      description: doc.description,
      startDate: doc.startDate,
      endDate: doc.endDate,
      isActive: active,
      isCompleted: doc.isCompleted ?? false,
      statistics,
      unfinishedTaskIds: doc.unFinishedTasks,
      ...times(doc),
    },
    dropped,
  };
};

/** A reference kept only when the table has it; otherwise cleared and reported. */
const known = (set: Set<string>, id: string | null, field: string, dropped: string[]) => {
  if (!id) return null;

  if (set.has(id)) return id;
  dropped.push(`${field}: not found, cleared`);

  return null;
};

const issueOf = (
  doc: Pick<OldTask, 'githubIssueUrl' | 'githubRepoName' | 'githubIssueNumber'>,
) => ({
  url: doc.githubIssueUrl,
  repo: doc.githubRepoName,
  number: doc.githubIssueNumber,
});

export const convertTask = (doc: OldTask, ctx: Context): Converted<typeof tasks.$inferInsert> => {
  if (!doc.name) return { skip: 'no name' };

  const status = doc.status ? ctx.target.statuses.get(doc.status) : undefined;

  if (!doc.status || !status) return { skip: 'status not found' };

  const dropped: string[] = [];
  const { teamId } = status;

  // The status names the task's team: a task whose team is gone, or that kept an old team's
  // status, lands where its status is.
  if (doc.teamId !== teamId) {
    dropped.push(
      doc.teamId && ctx.target.teams.has(doc.teamId)
        ? "teamId: its status belongs to another team, placed in the status's team"
        : "teamId: team not found, placed in its status's team",
    );
  }

  const number = ctx.target.taskNumbers.claim(teamId, doc.number);

  if (number !== doc.number) dropped.push('number: missing or taken in the team, renumbered');

  if (doc.segmentIds.length > 0) dropped.push('segmentIds: tasks have no segments');

  if (doc.dataExtensions && Object.keys(doc.dataExtensions).length > 0) {
    dropped.push('dataExtensions: tasks have no data extensions');
  }

  return {
    row: {
      id: doc.id,
      orgId: ctx.orgId,
      teamId,
      number,
      name: doc.name,
      description: taskDescription(doc.description, issueOf(doc)),
      statusId: doc.status,
      statusType: status.type,
      statusChangedAt: doc.statusChangedDate,
      priority: priorityOf(doc.priority, dropped),
      assigneeId: one(ctx, 'user', doc.assigneeId),
      createdBy: one(ctx, 'user', doc.createdBy),
      tagIds: tagIdsOf(ctx, [...doc.tagIds, ...doc.labelIds], dropped),
      customerId: one(ctx, 'customer', doc.customerId),
      companyId: one(ctx, 'company', doc.companyId),
      startDate: doc.startDate,
      targetDate: doc.targetDate,
      cycleId: known(ctx.target.cycles, doc.cycleId, 'cycleId', dropped),
      projectId: known(ctx.target.projects, doc.projectId, 'projectId', dropped),
      milestoneId: known(ctx.target.milestones, doc.milestoneId, 'milestoneId', dropped),
      estimatePoint: doc.estimatePoint,
      ...times(doc),
    },
    dropped,
  };
};

const TRIAGE_STATUSES = new Set<number>([STATUS_TYPES.triage, STATUS_TYPES.cancelled]);

export const convertTriage = (
  doc: OldTriage,
  ctx: Context,
): Converted<typeof triages.$inferInsert> => {
  if (!doc.teamId || !ctx.target.teams.has(doc.teamId)) return { skip: 'team not found' };

  if (!doc.name) return { skip: 'no name' };

  if (doc.type && doc.type !== 'triage') return { skip: `type ${doc.type}: not a triage` };

  const status = doc.status ?? STATUS_TYPES.triage;

  if (!TRIAGE_STATUSES.has(status)) return { skip: `status ${status}: not waiting or declined` };

  const dropped: string[] = [];
  const number = ctx.target.triageNumbers.claim(doc.teamId, doc.number);

  if (number !== doc.number) dropped.push('number: missing or taken in the team, renumbered');

  return {
    row: {
      id: doc.id,
      orgId: ctx.orgId,
      teamId: doc.teamId,
      number,
      name: doc.name,
      description: taskDescription(doc.description, issueOf(doc)),
      status,
      priority: priorityOf(doc.priority, dropped),
      tagIds: tagIdsOf(ctx, doc.tagIds, dropped),
      customerId: one(ctx, 'customer', doc.customerId),
      companyId: one(ctx, 'company', doc.companyId),
      createdBy: one(ctx, 'user', doc.createdBy),
      ...times(doc),
    },
    dropped,
  };
};

export const convertTemplate = (
  doc: OldTemplate,
  ctx: Context,
): Converted<typeof templates.$inferInsert> => {
  if (!doc.teamId || !ctx.target.teams.has(doc.teamId)) return { skip: 'team not found' };

  if (!doc.name) return { skip: 'no name' };

  return {
    row: {
      id: doc.id,
      orgId: ctx.orgId,
      teamId: doc.teamId,
      name: doc.name,
      defaults: doc.defaults ?? {},
      createdBy: one(ctx, 'user', doc.createdBy),
      ...times(doc),
    },
    dropped: [],
  };
};
