import type { PluginManifest } from '@erxes/core-contract';

/**
 * What core's customer filter reads from operation (the manifest's `relations`): each
 * customer's tasks, projects and requests (triage), from the views of
 * `drizzle/0004_customer_relations.sql`. "Tasks: count ≥ 1 where Status is In progress",
 * "Projects: latest Target date in the next 30 days". Choices are the views' labels.
 */

export const STATUS = {
  key: 'status',
  label: 'Status',
  type: 'select' as const,
  options: ['Backlog', 'Todo', 'In progress', 'Done', 'Cancelled'],
};

export const PRIORITY = {
  key: 'priority',
  label: 'Priority',
  type: 'select' as const,
  options: ['No priority', 'Urgent', 'High', 'Medium', 'Low'],
};

/** A project's own statuses (`db/projectStatus.ts`), as its pickers name them. */
const PROJECT_STATUS = {
  key: 'status',
  label: 'Status',
  type: 'select' as const,
  options: ['Backlog', 'Planned', 'In progress', 'Paused', 'Completed', 'Cancelled'],
};

const TEAM = { key: 'team', label: 'Team', type: 'text' } as const;

// The values of `PERMISSIONS` in core.ts, which imports this file.
export const RELATIONS = [
  {
    key: 'tasks',
    contentType: 'customer',
    label: 'Tasks',
    view: 'operation_customer_tasks',
    permission: 'operation.task.view',
    fields: [
      STATUS,
      PRIORITY,
      TEAM,
      { key: 'project', label: 'Project', type: 'text' },
      { key: 'assignee', label: 'Assignee', type: 'member' },
      { key: 'created_at', label: 'Created', type: 'date', measures: ['min', 'max'] },
      { key: 'target_date', label: 'Target date', type: 'date', measures: ['max'] },
    ],
  },
  {
    key: 'projects',
    contentType: 'customer',
    label: 'Projects',
    view: 'operation_customer_projects',
    permission: 'operation.project.view',
    fields: [
      PROJECT_STATUS,
      PRIORITY,
      { key: 'lead', label: 'Lead', type: 'member' },
      { key: 'created_at', label: 'Created', type: 'date', measures: ['max'] },
      { key: 'target_date', label: 'Target date', type: 'date', measures: ['max'] },
    ],
  },
  {
    key: 'requests',
    contentType: 'customer',
    label: 'Requests',
    view: 'operation_customer_requests',
    permission: 'operation.triage.view',
    fields: [
      { key: 'status', label: 'Status', type: 'select', options: ['Waiting', 'Declined'] },
      PRIORITY,
      TEAM,
      { key: 'created_at', label: 'Created', type: 'date', measures: ['max'] },
    ],
  },
] satisfies NonNullable<PluginManifest['relations']>;
