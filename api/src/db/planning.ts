import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  check,
  foreignKey,
  index,
  primaryKey,
  text,
  timestamp,
  unique,
} from 'drizzle-orm/pg-core';
import { date, id, timestamps } from './columns.ts';
import { HEALTHS } from './projectStatus.ts';
import { projects } from './schema.ts';
import { table } from './table.ts';

// Planning above projects, as Linear has it: updates that say how a project is going, and
// initiatives that group projects into a roadmap.

export const INITIATIVE_STATUSES = ['planned', 'active', 'completed'] as const;

/** `<table>.(org_id, project_id)` → a project, removed with it. */
const projectKey = (name: string, orgId: AnyPgColumn, projectId: AnyPgColumn) =>
  foreignKey({
    name: `operation_${name}_project_fkey`,
    columns: [orgId, projectId],
    foreignColumns: [projects.orgId, projects.id],
  }).onDelete('cascade');

/** A post on a project: its health and what happened, newest first on the project page. */
export const projectUpdates = table(
  'project_updates',
  {
    id: id(),
    orgId: text().notNull(),
    projectId: text().notNull(),
    health: text({ enum: HEALTHS }).notNull(),
    body: text().notNull(),
    createdBy: text(),
    ...timestamps,
  },
  (t) => [
    projectKey('project_updates', t.orgId, t.projectId),
    index('operation_project_updates_project_idx').on(t.projectId, t.createdAt.desc(), t.id),
    check(
      'operation_project_updates_health_check',
      sql`${t.health} in ('onTrack', 'atRisk', 'offTrack')`,
    ),
  ],
);

/** A goal that groups projects: their progress and health roll up to it. */
export const initiatives = table(
  'initiatives',
  {
    id: id(),
    orgId: text().notNull(),
    name: text().notNull(),
    description: text(),
    status: text({ enum: INITIATIVE_STATUSES }).notNull().default('planned'),
    ownerId: text(),
    targetDate: date(),
    createdBy: text(),
    ...timestamps,
  },
  (t) => [
    unique('operation_initiatives_org_id_key').on(t.orgId, t.id),
    index('operation_initiatives_org_name_idx').on(t.orgId, sql`lower(${t.name})`),
    check(
      'operation_initiatives_status_check',
      sql`${t.status} in ('planned', 'active', 'completed')`,
    ),
  ],
);

/** The projects of an initiative; a project can be in several. */
export const initiativeProjects = table(
  'initiative_projects',
  {
    initiativeId: text().notNull(),
    projectId: text().notNull(),
    orgId: text().notNull(),
    createdAt: timestamp({ withTimezone: true, precision: 3 }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({
      name: 'operation_initiative_projects_pkey',
      columns: [t.initiativeId, t.projectId],
    }),
    foreignKey({
      name: 'operation_initiative_projects_initiative_fkey',
      columns: [t.orgId, t.initiativeId],
      foreignColumns: [initiatives.orgId, initiatives.id],
    }).onDelete('cascade'),
    projectKey('initiative_projects', t.orgId, t.projectId),
    index('operation_initiative_projects_project_idx').on(t.projectId),
  ],
);
