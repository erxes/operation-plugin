import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { table } from './table.ts';

// Every table has `org_id` (the core organisation) under row-level security
// (`core_enable_tenant_rls` in the migrations). Ids are text, so imported
// Mongo `_id`s keep their value and references survive the import.

const id = () =>
  text()
    .primaryKey()
    .$defaultFn(() => randomUUID());

const timestamps = {
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

const date = () => timestamp({ withTimezone: true });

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

/** Priority 0 is none; 1 urgent, 2 high, 3 medium, 4 low. */
const priority = () => integer().notNull().default(0);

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
    ...timestamps,
  },
  (t) => [
    index('operation_teams_org_created_idx').on(t.orgId, t.createdAt),
    check('operation_teams_estimate_type_check', sql`${t.estimateType} between 1 and 4`),
  ],
);

/** A team member is a core team member (user id) in one of the plugin's teams. */
export const teamMembers = table(
  'team_members',
  {
    teamId: text()
      .notNull()
      .references(() => teams.id, { onDelete: 'cascade' }),
    memberId: text().notNull(),
    orgId: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: 'operation_team_members_pkey', columns: [t.teamId, t.memberId] }),
    index('operation_team_members_member_idx').on(t.orgId, t.memberId),
  ],
);

export const statuses = table(
  'statuses',
  {
    id: id(),
    orgId: text().notNull(),
    teamId: text()
      .notNull()
      .references(() => teams.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    description: text().notNull().default(''),
    color: text().notNull(),
    type: integer().notNull(),
    order: integer().notNull().default(0),
    ...timestamps,
  },
  (t) => [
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
    /** A status type (STATUS_TYPES), not a team status: projects span teams. */
    status: integer().notNull().default(STATUS_TYPES.backlog),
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
    index('operation_projects_org_status_idx').on(t.orgId, t.status, t.createdAt.desc(), t.id),
    index('operation_projects_team_ids_idx').using('gin', t.teamIds),
    uniqueIndex('operation_projects_converted_from_key')
      .on(t.convertedFromId)
      .where(sql`${t.convertedFromId} is not null`),
    check('operation_projects_has_team', sql`cardinality(${t.teamIds}) > 0`),
  ],
);

export const milestones = table(
  'milestones',
  {
    id: id(),
    orgId: text().notNull(),
    projectId: text()
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    description: text(),
    targetDate: date(),
    createdBy: text(),
    ...timestamps,
  },
  (t) => [index('operation_milestones_project_idx').on(t.projectId, t.createdAt.desc())],
);

export type CycleStatistics = {
  progress: Progress;
  progressByMember: (Progress & { assigneeId: string | null })[];
  progressByProject: (Progress & { projectId: string | null })[];
  chart: ProgressChart;
};

export type Progress = {
  totalScope: number;
  totalStartedScope: number;
  totalCompletedScope: number;
};

export type ProgressChart = {
  totalScope: number;
  chartData: { date: string; started: number; completed: number }[];
};

export const cycles = table(
  'cycles',
  {
    id: id(),
    orgId: text().notNull(),
    teamId: text()
      .notNull()
      .references(() => teams.id, { onDelete: 'cascade' }),
    number: integer().notNull(),
    name: text().notNull(),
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
    uniqueIndex('operation_cycles_team_number_key').on(t.teamId, t.number),
    index('operation_cycles_team_start_idx').on(t.teamId, t.startDate),
    check('operation_cycles_dates_check', sql`${t.startDate} <= ${t.endDate}`),
  ],
);

export const tasks = table(
  'tasks',
  {
    id: id(),
    orgId: text().notNull(),
    teamId: text()
      .notNull()
      .references(() => teams.id, { onDelete: 'cascade' }),
    /** Per team: `<team>-<number>` in the UI. */
    number: integer().notNull(),
    name: text().notNull(),
    /** BlockNote document as JSON text. */
    description: text(),
    statusId: text()
      .notNull()
      .references(() => statuses.id),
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
    cycleId: text().references(() => cycles.id, { onDelete: 'set null' }),
    projectId: text().references(() => projects.id),
    milestoneId: text().references(() => milestones.id, { onDelete: 'set null' }),
    estimatePoint: integer(),
    propertiesData: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('operation_tasks_team_number_key').on(t.teamId, t.number),
    index('operation_tasks_org_updated_idx').on(t.orgId, t.updatedAt.desc(), t.id),
    index('operation_tasks_status_idx').on(t.statusId),
    index('operation_tasks_assignee_idx').on(t.orgId, t.assigneeId),
    index('operation_tasks_project_idx').on(t.projectId),
    index('operation_tasks_cycle_idx').on(t.cycleId),
    index('operation_tasks_milestone_idx').on(t.milestoneId),
  ],
);

/** Requests waiting to be accepted as tasks (or declined). */
export const triages = table(
  'triages',
  {
    id: id(),
    orgId: text().notNull(),
    teamId: text()
      .notNull()
      .references(() => teams.id, { onDelete: 'cascade' }),
    number: integer().notNull(),
    name: text().notNull(),
    description: text(),
    /** STATUS_TYPES.triage while waiting, STATUS_TYPES.cancelled once declined. */
    status: integer().notNull().default(STATUS_TYPES.triage),
    priority: priority(),
    tagIds: text().array().notNull().default([]),
    customerId: text(),
    companyId: text(),
    createdBy: text(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex('operation_triages_team_number_key').on(t.teamId, t.number),
    index('operation_triages_org_created_idx').on(t.orgId, t.createdAt.desc(), t.id),
  ],
);

/** Comments on a task, project or triage. */
export const notes = table(
  'notes',
  {
    id: id(),
    orgId: text().notNull(),
    contentType: text({ enum: ['task', 'project', 'triage'] }).notNull(),
    contentId: text().notNull(),
    /** BlockNote document as JSON text. */
    content: text().notNull(),
    mentions: text().array().notNull().default([]),
    createdBy: text().notNull(),
    ...timestamps,
  },
  (t) => [index('operation_notes_content_idx').on(t.contentId, t.createdAt)],
);

/** The history of a task or project: field changes, notes, conversions. */
export const activities = table(
  'activities',
  {
    id: id(),
    orgId: text().notNull(),
    contentId: text().notNull(),
    /** What changed: STATUS, ASSIGNEE, NOTE, CYCLE, MILESTONE, TRIAGE_ACCEPTANCE … */
    module: text().notNull(),
    /** CREATED, CHANGED, REMOVED, CONVERTED, ACCEPTED */
    action: text().notNull(),
    metadata: jsonb()
      .$type<{ newValue?: string | null; previousValue?: string | null }>()
      .notNull()
      .default({}),
    createdBy: text(),
    // The moment of the change, not of the transaction: one change can log several lines.
    createdAt: timestamp({ withTimezone: true })
      .notNull()
      .default(sql`clock_timestamp()`),
    updatedAt: timestamps.updatedAt,
  },
  (t) => [index('operation_activities_content_idx').on(t.contentId, t.createdAt, t.id)],
);

/** Saved defaults for new tasks in a team. */
export const templates = table(
  'templates',
  {
    id: id(),
    orgId: text().notNull(),
    teamId: text()
      .notNull()
      .references(() => teams.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    defaults: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    createdBy: text(),
    ...timestamps,
  },
  (t) => [index('operation_templates_team_idx').on(t.teamId, t.createdAt.desc())],
);

/** Tags for tasks and projects: core's tags are for customers and companies. */
export const tags = table(
  'tags',
  {
    id: id(),
    orgId: text().notNull(),
    name: text().notNull(),
    color: text().notNull().default('#6B7280'),
    ...timestamps,
  },
  (t) => [uniqueIndex('operation_tags_org_name_key').on(t.orgId, sql`lower(${t.name})`)],
);

/** Automation actions already run, by core's `Idempotency-Key`: a retry answers the same. */
export const actionRuns = table(
  'action_runs',
  {
    orgId: text().notNull(),
    key: text().notNull(),
    type: text().notNull(),
    output: jsonb().$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ name: 'operation_action_runs_pkey', columns: [t.orgId, t.key] })],
);

/** One row per organisation. */
export const settings = table('settings', {
  orgId: text().primaryKey(),
  /** IANA zone the daily cycle check and charts use. */
  timezone: text().notNull().default('UTC'),
  ...timestamps,
});
