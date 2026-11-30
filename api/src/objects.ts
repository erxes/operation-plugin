import type { PluginManifest } from '@erxes/core-contract';
import { PRIORITY, STATUS } from '#/relations.ts';

/**
 * Operation's record types that take Data Extensions fields (the manifest's `objects`): members
 * add fields to tasks and projects in core, the record keeps the values in `properties_data` by
 * field id, and `dataValues.check` checks a patch against them (`modules/properties.ts`). Core
 * reads each from its view in `drizzle/0012_record_fields.sql`: the values as `custom_fields`,
 * and the columns below for formulas and rollups. Types and permissions are `TIMELINES` and
 * `PERMISSIONS` in core.ts, which imports this file.
 */
export const OBJECTS = [
  {
    type: 'operation.task',
    label: 'Tasks',
    singularLabel: 'Task',
    icon: 'IconSquareCheck',
    permission: 'operation.task.view',
    updatePermission: 'operation.task.update',
    view: 'operation_task_fields',
    fields: [
      { key: 'number', label: 'Number', type: 'number', measures: [] },
      { key: 'name', label: 'Name', type: 'text' },
      STATUS,
      PRIORITY,
      { key: 'team', label: 'Team', type: 'text' },
      { key: 'project', label: 'Project', type: 'text' },
      { key: 'assignee', label: 'Assignee', type: 'member' },
      { key: 'estimate', label: 'Estimate', type: 'number' },
      { key: 'created_at', label: 'Created', type: 'date' },
      { key: 'start_date', label: 'Start date', type: 'date' },
      { key: 'target_date', label: 'Target date', type: 'date' },
    ],
  },
  {
    type: 'operation.project',
    label: 'Projects',
    singularLabel: 'Project',
    icon: 'IconBriefcase',
    permission: 'operation.project.view',
    updatePermission: 'operation.project.update',
    view: 'operation_project_fields',
    fields: [
      { key: 'name', label: 'Name', type: 'text' },
      STATUS,
      PRIORITY,
      { key: 'lead', label: 'Lead', type: 'member' },
      { key: 'created_at', label: 'Created', type: 'date' },
      { key: 'start_date', label: 'Start date', type: 'date' },
      { key: 'target_date', label: 'Target date', type: 'date' },
    ],
  },
] satisfies NonNullable<PluginManifest['objects']>;
