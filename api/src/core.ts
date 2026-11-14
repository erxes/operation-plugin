import type { PluginManifest } from '@erxes/core-contract';
import { createCoreClient } from '@erxes/plugin-sdk';
import { config, PLUGIN } from '#/config.ts';

/**
 * Core, called as this plugin: `core.forOrg(orgId).customers.get({ id })`.
 * Tokens last 15 minutes and carry the scopes the organisation granted.
 * Call core from the API only, outside request transactions.
 */
export const core = createCoreClient({
  coreUrl: config.coreUrl,
  plugin: PLUGIN,
  clientSecret: config.pluginSecret,
});

/**
 * The changes members can be granted in core's roles. Reading needs no grant:
 * the old plugin let every member read (`always: true`), and so does this one.
 */
export const PERMISSIONS = {
  teamCreate: 'operation.team.create',
  teamUpdate: 'operation.team.update',
  teamRemove: 'operation.team.remove',
  teamMembers: 'operation.team.members',
  statusManage: 'operation.status.manage',
  taskCreate: 'operation.task.create',
  taskUpdate: 'operation.task.update',
  taskRemove: 'operation.task.remove',
  triageCreate: 'operation.triage.create',
  triageUpdate: 'operation.triage.update',
  triageConvert: 'operation.triage.convert',
  projectCreate: 'operation.project.create',
  projectUpdate: 'operation.project.update',
  projectRemove: 'operation.project.remove',
  milestoneManage: 'operation.milestone.manage',
  cycleManage: 'operation.cycle.manage',
  cycleEnd: 'operation.cycle.end',
  noteCreate: 'operation.note.create',
  tagManage: 'operation.tag.manage',
  settingsManage: 'operation.settings.manage',
} as const;

/** Events the plugin publishes (automation triggers); those with `notify` reach inboxes. */
export const EVENTS = {
  taskCreated: 'operation.task.created',
  taskAssigned: 'operation.task.assigned',
  taskStatusChanged: 'operation.task.status_changed',
  taskCompleted: 'operation.task.completed',
  triageCreated: 'operation.triage.created',
  noteMentioned: 'operation.note.mentioned',
  teamMemberAdded: 'operation.team.member_added',
  projectCreated: 'operation.project.created',
  projectCompleted: 'operation.project.completed',
} as const;

/** Automation actions core can call at `/automations/actions/<type>`. */
export const ACTIONS = {
  taskCreate: 'operation.task.create',
  projectCreate: 'operation.project.create',
} as const;

const group = 'Operation';

/**
 * What the plugin adds to core, sent on every start. Everything it names
 * starts with `operation.`. A new scope waits for the owner's approval.
 */
export const manifest = {
  title: 'Operation',
  version: config.version,
  description: 'Teams, tasks, projects, cycles and triage',
  ui: { remote: 'operation_ui', entry: config.uiEntryUrl },
  api: { url: `${config.publicUrl}/api` },
  scopes: ['events:write', 'notifications:write', 'live:write'],
  permissions: [
    { action: PERMISSIONS.teamCreate, label: 'Create teams', group },
    { action: PERMISSIONS.teamUpdate, label: 'Change team settings', group },
    { action: PERMISSIONS.teamRemove, label: 'Delete teams', group },
    { action: PERMISSIONS.teamMembers, label: 'Add and remove team members', group },
    { action: PERMISSIONS.statusManage, label: 'Create and change team statuses', group },
    { action: PERMISSIONS.taskCreate, label: 'Create tasks', group },
    { action: PERMISSIONS.taskUpdate, label: 'Change tasks', group },
    { action: PERMISSIONS.taskRemove, label: 'Delete tasks', group },
    { action: PERMISSIONS.triageCreate, label: 'Create triage requests', group },
    { action: PERMISSIONS.triageUpdate, label: 'Change and decline triage requests', group },
    { action: PERMISSIONS.triageConvert, label: 'Accept triage requests as tasks', group },
    { action: PERMISSIONS.projectCreate, label: 'Create projects', group },
    { action: PERMISSIONS.projectUpdate, label: 'Change projects', group },
    { action: PERMISSIONS.projectRemove, label: 'Delete projects', group },
    { action: PERMISSIONS.milestoneManage, label: 'Create and change milestones', group },
    { action: PERMISSIONS.cycleManage, label: 'Create and change cycles', group },
    { action: PERMISSIONS.cycleEnd, label: 'End cycles early', group },
    { action: PERMISSIONS.noteCreate, label: 'Write notes', group },
    { action: PERMISSIONS.tagManage, label: 'Create and change tags', group },
    { action: PERMISSIONS.settingsManage, label: 'Change Operation settings', group },
  ],
  notificationKinds: [
    { kind: EVENTS.taskAssigned, label: 'A task is assigned to me' },
    { kind: EVENTS.noteMentioned, label: 'I am mentioned in a note' },
    { kind: EVENTS.triageCreated, label: 'A triage request reaches my team' },
    { kind: EVENTS.teamMemberAdded, label: 'I am added to a team' },
  ],
  events: [
    { type: EVENTS.taskCreated, label: 'Task created', subject: 'customer' },
    { type: EVENTS.taskAssigned, label: 'Task assigned' },
    { type: EVENTS.taskStatusChanged, label: 'Task status changed' },
    { type: EVENTS.taskCompleted, label: 'Task completed' },
    { type: EVENTS.triageCreated, label: 'Triage request created', subject: 'customer' },
    { type: EVENTS.noteMentioned, label: 'Member mentioned in a note' },
    { type: EVENTS.teamMemberAdded, label: 'Member added to a team' },
    { type: EVENTS.projectCreated, label: 'Project created' },
    { type: EVENTS.projectCompleted, label: 'Project completed' },
  ],
  actions: [
    {
      type: ACTIONS.taskCreate,
      label: 'Create a task',
      subject: 'any',
      fields: [
        { key: 'name', label: 'Name', type: 'text', required: true },
        { key: 'teamId', label: 'Team id', type: 'text', required: true },
        { key: 'description', label: 'Description', type: 'longtext', required: false },
        { key: 'assigneeId', label: 'Assignee', type: 'members', required: false },
        {
          key: 'priority',
          label: 'Priority (0 none, 1 urgent … 4 low)',
          type: 'number',
          required: false,
        },
        { key: 'targetDate', label: 'Due date', type: 'date', required: false },
      ],
    },
    {
      type: ACTIONS.projectCreate,
      label: 'Create a project',
      subject: 'any',
      fields: [
        { key: 'name', label: 'Name', type: 'text', required: true },
        { key: 'teamId', label: 'Team id', type: 'text', required: true },
        { key: 'description', label: 'Description', type: 'longtext', required: false },
        { key: 'leadId', label: 'Lead', type: 'members', required: false },
        { key: 'targetDate', label: 'Target date', type: 'date', required: false },
      ],
    },
  ],
} satisfies PluginManifest;
