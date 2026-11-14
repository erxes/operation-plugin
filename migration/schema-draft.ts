// Draft tables for operation, written by migration/checklist.ts from the Mongoose
// schemas. Nothing imports this file: move a table into api/src/db/schema.ts when
// you port its module, pick real types (integer, enums, foreign keys), then run
// `pnpm db:generate` and add its core_enable_tenant_rls line (schema-change skill).
import { boolean, doublePrecision, index, jsonb, text, timestamp } from 'drizzle-orm/pg-core';
import { table } from '../api/src/db/table.ts';

/** From `operation_tasks` (operation_api/src/modules/task/db/definitions/task.ts:4). */
export const operationTasks = table(
  'tasks',
  {
    // The Mongo `_id`, kept as text so references survive the import.
    id: text().primaryKey(),
    orgId: text().notNull(),
    name: text().notNull(), // String
    description: text(), // String
    status: text().notNull(), // ObjectId
    teamId: text().notNull(), // ObjectId
    priority: doublePrecision(), // Number
    labelIds: text().array(), // [String]
    tagIds: text().array(), // [String]
    customerId: text(), // String
    companyId: text(), // String
    assigneeId: text(), // String
    createdBy: text(), // String
    startDate: timestamp({ withTimezone: true }), // Date
    targetDate: timestamp({ withTimezone: true }), // Date
    cycleId: text(), // ObjectId
    projectId: text(), // ObjectId
    milestoneId: text(), // ObjectId
    estimatePoint: doublePrecision(), // Number
    statusChangedDate: timestamp({ withTimezone: true }), // Date
    number: doublePrecision(), // Number
    statusType: doublePrecision(), // Number
    githubIssueNumber: doublePrecision(), // Number
    githubIssueUrl: text(), // String
    githubRepoName: text(), // String
    propertiesData: jsonb(), // Mixed
    segmentIds: text().array(), // [String]
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('operation_tasks_org_idx').on(t.orgId)],
);

/** From `operation_teams` (operation_api/src/modules/team/db/definitions/team.ts:4). */
export const operationTeams = table(
  'teams',
  {
    // The Mongo `_id`, kept as text so references survive the import.
    id: text().primaryKey(),
    orgId: text().notNull(),
    icon: text(), // String
    memberIds: text().array(), // [String]
    name: text(), // String
    description: text(), // String
    estimateType: doublePrecision(), // Number
    cycleEnabled: boolean(), // Boolean
    triageEnabled: boolean(), // Boolean
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('operation_teams_org_idx').on(t.orgId)],
);

/** From `operation_team_members` (operation_api/src/modules/team/db/definitions/team.ts:21). */
export const operationTeamMembers = table(
  'team_members',
  {
    // The Mongo `_id`, kept as text so references survive the import.
    id: text().primaryKey(),
    orgId: text().notNull(),
    memberId: text(), // String
    teamId: text(), // ObjectId
    role: text(), // String
  },
  (t) => [index('operation_team_members_org_idx').on(t.orgId)],
);

/** From `operation_statuses` (operation_api/src/modules/status/db/definitions/status.ts:4). */
export const operationStatuses = table(
  'statuses',
  {
    // The Mongo `_id`, kept as text so references survive the import.
    id: text().primaryKey(),
    orgId: text().notNull(),
    name: text().notNull(), // String
    description: text(), // String
    color: text().notNull(), // String
    type: doublePrecision().notNull(), // Number
    teamId: text().notNull(), // ObjectId
    order: doublePrecision().notNull(), // Number
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('operation_statuses_org_idx').on(t.orgId)],
);

/** From `operation_projects` (operation_api/src/modules/project/db/definitions/project.ts:4). */
export const operationProjects = table(
  'projects',
  {
    // The Mongo `_id`, kept as text so references survive the import.
    id: text().primaryKey(),
    orgId: text().notNull(),
    name: text().notNull(), // String
    description: text(), // String
    status: doublePrecision(), // Number
    priority: doublePrecision(), // Number
    icon: text(), // String
    teamIds: text().array().notNull(), // [ObjectId]
    tagIds: text().array(), // [String]
    customerId: text(), // String
    companyId: text(), // String
    startDate: timestamp({ withTimezone: true }), // Date
    targetDate: timestamp({ withTimezone: true }), // Date
    leadId: text(), // String
    memberIds: text().array(), // [String]
    createdBy: text(), // String
    convertedFromId: text(), // ObjectId
    propertiesData: jsonb(), // Mixed
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('operation_projects_org_idx').on(t.orgId)],
);

/** From `operation_notes` (operation_api/src/modules/note/db/definitions/note.tsx:4). */
export const operationNotes = table(
  'notes',
  {
    // The Mongo `_id`, kept as text so references survive the import.
    id: text().primaryKey(),
    orgId: text().notNull(),
    content: text(), // String
    contentId: text(), // ObjectId
    createdBy: text(), // String
    mentions: text().array(), // [String]
    statusId: text(), // String
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('operation_notes_org_idx').on(t.orgId)],
);

/** From `operation_activities` (operation_api/src/modules/activity/db/definitions/activity.ts:13). */
export const operationActivities = table(
  'activities',
  {
    // The Mongo `_id`, kept as text so references survive the import.
    id: text().primaryKey(),
    orgId: text().notNull(),
    action: text().notNull(), // String
    contentId: text().notNull(), // ObjectId
    module: text().notNull(), // String
    metadata: jsonb(), // metadataSchema
    createdBy: text(), // String
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('operation_activities_org_idx').on(t.orgId)],
);

/** From `operation_cycles` (operation_api/src/modules/cycle/db/definitions/cycle.ts:4). */
export const operationCycles = table(
  'cycles',
  {
    // The Mongo `_id`, kept as text so references survive the import.
    id: text().primaryKey(),
    orgId: text().notNull(),
    name: text(), // String
    description: text(), // String
    startDate: timestamp({ withTimezone: true }), // Date
    endDate: timestamp({ withTimezone: true }), // Date
    teamId: text(), // ObjectId
    isCompleted: boolean(), // Boolean
    isActive: boolean(), // Boolean
    statistics: jsonb(), // Object
    donePercent: doublePrecision(), // Number
    unFinishedTasks: text().array(), // [ObjectId]
    number: doublePrecision(), // Number
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('operation_cycles_org_idx').on(t.orgId)],
);

/** From `operation_milestones` (operation_api/src/modules/milestone/db/definitions/milestone.ts:4). */
export const operationMilestones = table(
  'milestones',
  {
    // The Mongo `_id`, kept as text so references survive the import.
    id: text().primaryKey(),
    orgId: text().notNull(),
    name: text().notNull(), // String
    description: text(), // String
    targetDate: timestamp({ withTimezone: true }), // Date
    projectId: text().notNull(), // ObjectId
    createdBy: text(), // String
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('operation_milestones_org_idx').on(t.orgId)],
);

/** From `operation_triage` (operation_api/src/modules/task/db/definitions/triage.ts:5). */
export const operationTriage = table(
  'triage',
  {
    // The Mongo `_id`, kept as text so references survive the import.
    id: text().primaryKey(),
    orgId: text().notNull(),
    name: text().notNull(), // String
    description: text(), // String
    teamId: text().notNull(), // ObjectId
    createdBy: text(), // String
    type: text(), // String
    number: doublePrecision(), // Number
    priority: doublePrecision(), // Number
    status: doublePrecision(), // Number
    githubIssueNumber: doublePrecision(), // Number
    githubIssueUrl: text(), // String
    githubRepoName: text(), // String
    customerId: text(), // String
    companyId: text(), // String
    tagIds: text().array(), // [String]
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('operation_triage_org_idx').on(t.orgId)],
);

/** From `operation_templates` (operation_api/src/modules/template/db/definitions/template.ts:3). */
export const operationTemplates = table(
  'templates',
  {
    // The Mongo `_id`, kept as text so references survive the import.
    id: text().primaryKey(),
    orgId: text().notNull(),
    name: text().notNull(), // String
    defaults: jsonb(), // Object
    teamId: text().notNull(), // String
    createdBy: text(), // String
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('operation_templates_org_idx').on(t.orgId)],
);

/** From `operation_github_configs` (operation_api/src/modules/githubIntegration/db/definitions/githubConfig.ts:3). */
export const operationGithubConfigs = table(
  'github_configs',
  {
    // The Mongo `_id`, kept as text so references survive the import.
    id: text().primaryKey(),
    orgId: text().notNull(),
    teamId: text().notNull(), // ObjectId
    repoName: text().notNull(), // String
    installationId: doublePrecision().notNull(), // Number
    syncMode: text().notNull(), // String
    subdomain: text().notNull(), // String
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('operation_github_configs_org_idx').on(t.orgId)],
);

/** From `operation_github_connections` (operation_api/src/modules/githubIntegration/db/definitions/githubConnection.ts:3). */
export const operationGithubConnections = table(
  'github_connections',
  {
    // The Mongo `_id`, kept as text so references survive the import.
    id: text().primaryKey(),
    orgId: text().notNull(),
    installationId: doublePrecision().notNull(), // Number
    orgName: text().notNull(), // String
    orgAvatarUrl: text(), // String
    orgType: text().notNull(), // String
    initiatedUserId: text(), // ObjectId
    isActive: boolean().notNull(), // Boolean
    subdomain: text().notNull(), // String
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('operation_github_connections_org_idx').on(t.orgId)],
);

/** From `operation_github_milestone_mappings` (operation_api/src/modules/githubIntegration/db/definitions/githubMilestoneMapping.ts:3). */
export const operationGithubMilestoneMappings = table(
  'github_milestone_mappings',
  {
    // The Mongo `_id`, kept as text so references survive the import.
    id: text().primaryKey(),
    orgId: text().notNull(),
    subdomain: text().notNull(), // String
    installationId: doublePrecision().notNull(), // Number
    repoName: text().notNull(), // String
    erxesMilestoneId: text().notNull(), // ObjectId
    githubMilestoneId: doublePrecision().notNull(), // Number
    githubMilestoneNumber: doublePrecision().notNull(), // Number
    githubMilestoneTitle: text().notNull(), // String
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('operation_github_milestone_mappings_org_idx').on(t.orgId)],
);
