import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  boolean,
  check,
  doublePrecision,
  foreignKey,
  index,
  integer,
  jsonb,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { type CycleStatistics, date, id, priority, timestamps } from './columns.ts';
import { HEALTHS, PROJECT_STATUSES, type ProjectStatus } from './projectStatus.ts';
import { table } from './table.ts';

// Every table has `org_id` (the core organisation) under row-level security
// (`core_enable_tenant_rls` in the migrations). Every foreign key includes `org_id`, so a row can
// only point at a row of its own organisation: foreign key checks don't see row-level security.

/** Status types, in the order lists show them: started, unstarted, backlog, completed, cancelled. */
export const STATUS_TYPES = {
  started: 1,
  unstarted: 2,
  backlog: 3,
  completed: 4,
  cancelled: 5,
  triage: 6,
} as const;

/** How a team estimates tasks; `notInUse` hides estimates and clears them. */
export const ESTIMATE_TYPES = { notInUse: 1, linear: 2, fibonacci: 3, exponential: 4 } as const;

/** How many months after closing a team's done and cancelled tasks are archived; 0 never. */
export const AUTO_ARCHIVE_MONTHS = [0, 1, 3, 6, 12] as const;

export const teams = table(
  'teams',
  {
    id: id(),
    orgId: text().notNull(),
    name: text().notNull(),
    description: text().notNull().default(''),
    icon: text().notNull().default('IconUsersGroup'),
    estimateType: integer().notNull().default(ESTIMATE_TYPES.notInUse),
    cycleEnabled: boolean().notNull().default(false),
    triageEnabled: boolean().notNull().default(false),
    /** Done and cancelled tasks are archived this many months after they closed; 0 never. */
    autoArchiveMonths: integer().$type<(typeof AUTO_ARCHIVE_MONTHS)[number]>().notNull().default(0),
    ...timestamps,
  },
  (t) => [
    unique('operation_teams_org_id_key').on(t.orgId, t.id),
    index('operation_teams_org_created_idx').on(t.orgId, t.createdAt),
    check('operation_teams_estimate_type_check', sql`${t.estimateType} between 1 and 4`),
    check(
      'operation_teams_auto_archive_months_check',
      sql`${t.autoArchiveMonths} in (0, 1, 3, 6, 12)`,
    ),
  ],
);

/** `<table>.(org_id, team_id)` → the team, removed with it. */
const teamKey = (name: string, t: { orgId: AnyPgColumn; teamId: AnyPgColumn }) =>
  foreignKey({
    name: `operation_${name}_team_fkey`,
    columns: [t.orgId, t.teamId],
    foreignColumns: [teams.orgId, teams.id],
  }).onDelete('cascade');

/** A team member is a core team member (user id) in one of the plugin's teams. */
export const teamMembers = table(
  'team_members',
  {
    teamId: text().notNull(),
    memberId: text().notNull(),
    orgId: text().notNull(),
    createdAt: timestamp({ withTimezone: true, precision: 3 }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: 'operation_team_members_pkey', columns: [t.teamId, t.memberId] }),
    index('operation_team_members_member_idx').on(t.orgId, t.memberId),
    teamKey('team_members', t),
  ],
);

export const statuses = table(
  'statuses',
  {
    id: id(),
    orgId: text().notNull(),
    teamId: text().notNull(),
    name: text().notNull(),
    description: text().notNull().default(''),
    color: text().notNull(),
    type: integer().notNull(),
    order: integer().notNull().default(0),
    ...timestamps,
  },
  (t) => [
    unique('operation_statuses_org_id_key').on(t.orgId, t.id),
    teamKey('statuses', t),
    index('operation_statuses_team_idx').on(t.teamId, t.type, t.order),
    check('operation_statuses_type_check', sql`${t.type} between 1 and 5`),
  ],
);

export const projects = table(
  'projects',
  {
    id: id(),
    orgId: text().notNull(),
    name: text().notNull(),
    description: text(),
    icon: text(),
    /** PROJECT_STATUSES: projects span teams, so not a team's status. */
    status: integer().$type<ProjectStatus>().notNull().default(PROJECT_STATUSES.backlog),
    /** The latest update's health, and when it was posted; none until one is. */
    health: text({ enum: HEALTHS }),
    healthUpdatedAt: date(),
    priority: priority(),
    teamIds: text().array().notNull(),
    tagIds: text().array().notNull().default([]),
    leadId: text(),
    memberIds: text().array().notNull().default([]),
    customerId: text(),
    companyId: text(),
    startDate: date(),
    targetDate: date(),
    /** The task this project was converted from. */
    convertedFromId: text(),
    propertiesData: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    createdBy: text(),
    ...timestamps,
  },
  (t) => [
    unique('operation_projects_org_id_key').on(t.orgId, t.id),
    index('operation_projects_org_status_idx').on(t.orgId, t.status, t.createdAt.desc(), t.id),
    index('operation_projects_team_ids_idx').using('gin', t.teamIds),
    uniqueIndex('operation_projects_converted_from_key')
      .on(t.convertedFromId)
      .where(sql`${t.convertedFromId} is not null`),
    check('operation_projects_has_team', sql`cardinality(${t.teamIds}) > 0`),
    check('operation_projects_status_check', sql`${t.status} between 1 and 6`),
    check('operation_projects_health_check', sql`${t.health} in ('onTrack', 'atRisk', 'offTrack')`),
  ],
);

export const milestones = table(
  'milestones',
  {
    id: id(),
    orgId: text().notNull(),
    projectId: text().notNull(),
    name: text().notNull(),
    description: text(),
    targetDate: date(),
    createdBy: text(),
    ...timestamps,
  },
  (t) => [
    unique('operation_milestones_org_id_key').on(t.orgId, t.id),
    foreignKey({
      name: 'operation_milestones_project_fkey',
      columns: [t.orgId, t.projectId],
      foreignColumns: [projects.orgId, projects.id],
    }).onDelete('cascade'),
    index('operation_milestones_project_idx').on(t.projectId, t.createdAt.desc()),
  ],
);

export const cycles = table(
  'cycles',
  {
    id: id(),
    orgId: text().notNull(),
    teamId: text().notNull(),
    number: integer().notNull(),
    /** Without one, a cycle shows as "Cycle <number>" in the member's language. */
    name: text(),
    description: text(),
    startDate: date().notNull(),
    endDate: date().notNull(),
    isActive: boolean().notNull().default(false),
    isCompleted: boolean().notNull().default(false),
    /** Frozen when the cycle ends, so its report doesn't change afterwards. */
    statistics: jsonb().$type<CycleStatistics>(),
    /** Tasks still open when it ended (moved to the next cycle). */
    unfinishedTaskIds: text().array().notNull().default([]),
    ...timestamps,
  },
  (t) => [
    unique('operation_cycles_org_id_key').on(t.orgId, t.id),
    teamKey('cycles', t),
    uniqueIndex('operation_cycles_team_number_key').on(t.teamId, t.number),
    // One active cycle per team, however many members or jobs start one at once.
    uniqueIndex('operation_cycles_team_active_key')
      .on(t.teamId)
      .where(sql`${t.isActive}`),
    index('operation_cycles_team_start_idx').on(t.teamId, t.startDate),
    check('operation_cycles_dates_check', sql`${t.startDate} <= ${t.endDate}`),
  ],
);

export const tasks = table(
  'tasks',
  {
    id: id(),
    orgId: text().notNull(),
    teamId: text().notNull(),
    /** Per team: `<team>-<number>` in the UI. */
    number: integer().notNull(),
    name: text().notNull(),
    /** BlockNote document as JSON text. */
    description: text(),
    statusId: text().notNull(),
    /** The status's type, kept here for filters and progress. */
    statusType: integer().notNull(),
    statusChangedAt: date(),
    priority: priority(),
    assigneeId: text(),
    createdBy: text(),
    tagIds: text().array().notNull().default([]),
    customerId: text(),
    companyId: text(),
    startDate: date(),
    targetDate: date(),
    /** Removing the cycle clears it (`cycles.remove`). */
    cycleId: text(),
    projectId: text(),
    /** Removing the milestone clears it (`milestones.remove`). */
    milestoneId: text(),
    estimatePoint: integer(),
    /** The task this one is a sub-task of, in any team. Deleting the parent clears it. */
    parentId: text(),
    /** Archived tasks leave lists and boards until restored. */
    archivedAt: date(),
    /** The manual order, smallest first, across the organisation: a new task goes to the top. */
    sortOrder: doublePrecision().notNull().default(0),
    propertiesData: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    ...timestamps,
  },
  (t) => [
    unique('operation_tasks_org_id_key').on(t.orgId, t.id),
    foreignKey({
      name: 'operation_tasks_parent_fkey',
      columns: [t.orgId, t.parentId],
      foreignColumns: [t.orgId, t.id],
    }),
    teamKey('tasks', t),
    foreignKey({
      name: 'operation_tasks_status_fkey',
      columns: [t.orgId, t.statusId],
      foreignColumns: [statuses.orgId, statuses.id],
    }),
    foreignKey({
      name: 'operation_tasks_cycle_fkey',
      columns: [t.orgId, t.cycleId],
      foreignColumns: [cycles.orgId, cycles.id],
    }),
    foreignKey({
      name: 'operation_tasks_project_fkey',
      columns: [t.orgId, t.projectId],
      foreignColumns: [projects.orgId, projects.id],
    }),
    foreignKey({
      name: 'operation_tasks_milestone_fkey',
      columns: [t.orgId, t.milestoneId],
      foreignColumns: [milestones.orgId, milestones.id],
    }),
    uniqueIndex('operation_tasks_team_number_key').on(t.teamId, t.number),
    index('operation_tasks_org_updated_idx').on(t.orgId, t.updatedAt.desc(), t.id),
    // A board column or list group: one status's tasks, last updated first.
    index('operation_tasks_status_updated_idx').on(t.statusId, t.updatedAt.desc(), t.id.desc()),
    index('operation_tasks_assignee_idx').on(t.orgId, t.assigneeId),
    index('operation_tasks_project_idx').on(t.projectId),
    index('operation_tasks_cycle_idx').on(t.cycleId),
    index('operation_tasks_milestone_idx').on(t.milestoneId),
    index('operation_tasks_parent_idx').on(t.parentId),
    index('operation_tasks_org_sort_idx').on(t.orgId, t.sortOrder, t.id),
  ],
);

/** Requests waiting to be accepted as tasks (or declined). */
export const triages = table(
  'triages',
  {
    id: id(),
    orgId: text().notNull(),
    teamId: text().notNull(),
    number: integer().notNull(),
    name: text().notNull(),
    description: text(),
    /** STATUS_TYPES.triage while waiting, STATUS_TYPES.cancelled once declined. */
    status: integer().notNull().default(STATUS_TYPES.triage),
    /** Why it was declined, shown on the declined request. */
    declineReason: text(),
    /** The task it was declined as a duplicate of; its requester follows that task. */
    duplicateOfId: text(),
    /** Out of the inbox until then; it comes back by itself. */
    snoozedUntil: date(),
    priority: priority(),
    tagIds: text().array().notNull().default([]),
    customerId: text(),
    companyId: text(),
    createdBy: text(),
    ...timestamps,
  },
  (t) => [
    unique('operation_triages_org_id_key').on(t.orgId, t.id),
    teamKey('triages', t),
    uniqueIndex('operation_triages_team_number_key').on(t.teamId, t.number),
    index('operation_triages_org_created_idx').on(t.orgId, t.createdAt.desc(), t.id),
  ],
);

/** Saved defaults for new tasks in a team. */
export const templates = table(
  'templates',
  {
    id: id(),
    orgId: text().notNull(),
    teamId: text().notNull(),
    name: text().notNull(),
    defaults: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    createdBy: text(),
    ...timestamps,
  },
  (t) => [
    teamKey('templates', t),
    index('operation_templates_team_idx').on(t.teamId, t.createdAt.desc()),
  ],
);
