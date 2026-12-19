import type { PluginManifest } from '@erxes/core-contract';
import { PROJECT_STATUSES } from '#/db/projectStatus.ts';

/** Automation actions core can call at `/automations/actions/<type>`. */
export const ACTIONS = {
  taskCreate: 'operation.task.create',
  taskUpdate: 'operation.task.update',
  projectCreate: 'operation.project.create',
  projectUpdate: 'operation.project.update',
} as const;

type Field = NonNullable<PluginManifest['actions']>[number]['fields'][number];

const text = (key: string, label: string, required = false): Field => ({
  key,
  label,
  type: 'text',
  required,
});

const ids = (key: string, label: string): Field => ({
  ...text(key, label),
  description: 'Ids separated by commas',
});

const PRIORITY: Field = {
  key: 'priority',
  label: 'Priority',
  type: 'select',
  required: false,
  options: [
    { value: '0', label: 'No priority' },
    { value: '1', label: 'Urgent' },
    { value: '2', label: 'High' },
    { value: '3', label: 'Medium' },
    { value: '4', label: 'Low' },
  ],
};

const PROJECT_STATUS: Field = {
  key: 'status',
  label: 'Status',
  type: 'select',
  required: false,
  options: [
    { value: String(PROJECT_STATUSES.backlog), label: 'Backlog' },
    { value: String(PROJECT_STATUSES.planned), label: 'Planned' },
    { value: String(PROJECT_STATUSES.started), label: 'In progress' },
    { value: String(PROJECT_STATUSES.paused), label: 'Paused' },
    { value: String(PROJECT_STATUSES.completed), label: 'Completed' },
    { value: String(PROJECT_STATUSES.cancelled), label: 'Cancelled' },
  ],
};

const TASK_FIELDS: Field[] = [
  text('statusId', 'Status id'),
  { key: 'description', label: 'Description', type: 'longtext', required: false },
  PRIORITY,
  { key: 'assigneeId', label: 'Assignee', type: 'members', required: false },
  text('projectId', 'Project id'),
  text('milestoneId', 'Milestone id'),
  text('cycleId', 'Cycle id'),
  ids('tagIds', 'Tag ids'),
  { key: 'estimatePoint', label: 'Estimate', type: 'number', required: false },
  { key: 'startDate', label: 'Start date', type: 'date', required: false },
  { key: 'targetDate', label: 'Due date', type: 'date', required: false },
];

const PROJECT_FIELDS: Field[] = [
  { key: 'description', label: 'Description', type: 'longtext', required: false },
  PROJECT_STATUS,
  PRIORITY,
  { key: 'leadId', label: 'Lead', type: 'members', required: false },
  { key: 'memberIds', label: 'Members', type: 'members', required: false },
  ids('tagIds', 'Tag ids'),
  { key: 'startDate', label: 'Start date', type: 'date', required: false },
  { key: 'targetDate', label: 'Target date', type: 'date', required: false },
];

/** The manifest's `actions`: what an automation step fills in for each. */
export const actionDefinitions = [
  {
    type: ACTIONS.taskCreate,
    label: 'Create a task',
    subject: 'any',
    fields: [text('name', 'Name', true), text('teamId', 'Team id', true), ...TASK_FIELDS],
  },
  {
    type: ACTIONS.taskUpdate,
    label: 'Change a task',
    description: 'Sets the fields given; empty fields stay as they are.',
    fields: [text('taskId', 'Task id', true), text('name', 'Name'), ...TASK_FIELDS],
  },
  {
    type: ACTIONS.projectCreate,
    label: 'Create a project',
    subject: 'any',
    fields: [
      text('name', 'Name', true),
      { ...ids('teamIds', 'Team ids'), required: true },
      ...PROJECT_FIELDS,
    ],
  },
  {
    type: ACTIONS.projectUpdate,
    label: 'Change a project',
    description: 'Sets the fields given; empty fields stay as they are.',
    fields: [text('projectId', 'Project id', true), text('name', 'Name'), ...PROJECT_FIELDS],
  },
] satisfies PluginManifest['actions'];
