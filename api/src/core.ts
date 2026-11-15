import type { PluginManifest } from '@erxes/core-contract';
import { createCoreClient } from '@erxes/plugin-sdk';
import { config, PLUGIN } from '#/config.ts';
import { actionDefinitions } from '#/modules/automations/manifest.ts';
import { CONTACT_EVENTS } from '#/modules/contacts/contacts.ts';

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

/** The actions members can be granted in core's roles. */
export const PERMISSIONS = {
  teamView: 'operation.team.view',
  statusView: 'operation.status.view',
  taskView: 'operation.task.view',
  triageView: 'operation.triage.view',
  projectView: 'operation.project.view',
  milestoneView: 'operation.milestone.view',
  cycleView: 'operation.cycle.view',
  noteView: 'operation.note.view',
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
  milestoneReached: 'operation.milestone.reached',
  teamWorkCompleted: 'operation.team.work_completed',
} as const;

/** Audit log actions: changes people must account for (deletions, team access, settings). */
export const AUDIT = {
  taskRemoved: 'operation.task.removed',
  projectRemoved: 'operation.project.removed',
  teamRemoved: 'operation.team.removed',
  teamMembersChanged: 'operation.team.members_changed',
  statusRemoved: 'operation.status.removed',
  milestoneRemoved: 'operation.milestone.removed',
  cycleRemoved: 'operation.cycle.removed',
  cycleEnded: 'operation.cycle.ended',
  triageDeclined: 'operation.triage.declined',
  settingsUpdated: 'operation.settings.updated',
} as const;

const group = 'Operation';

// The bundles an owner adds to a role in one click; each one builds on the one before.
const VIEW = [
  PERMISSIONS.teamView,
  PERMISSIONS.statusView,
  PERMISSIONS.taskView,
  PERMISSIONS.triageView,
  PERMISSIONS.projectView,
  PERMISSIONS.milestoneView,
  PERMISSIONS.cycleView,
  PERMISSIONS.noteView,
];

const MEMBER = [
  ...VIEW,
  PERMISSIONS.taskCreate,
  PERMISSIONS.taskUpdate,
  PERMISSIONS.triageCreate,
  PERMISSIONS.noteCreate,
];

const LEAD = [
  ...MEMBER,
  PERMISSIONS.teamUpdate,
  PERMISSIONS.teamMembers,
  PERMISSIONS.statusManage,
  PERMISSIONS.taskRemove,
  PERMISSIONS.triageUpdate,
  PERMISSIONS.triageConvert,
  PERMISSIONS.projectCreate,
  PERMISSIONS.projectUpdate,
  PERMISSIONS.projectRemove,
  PERMISSIONS.milestoneManage,
  PERMISSIONS.cycleManage,
  PERMISSIONS.cycleEnd,
  PERMISSIONS.tagManage,
];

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
  // Events, notifications, live signals and audit go through core's SQL
  // functions, which need no scope. customers:read: core sends customer and
  // company merges and deletions (CONTACT_EVENTS), and standalone Operation
  // names and picks contacts. users:read: standalone Operation names and
  // picks team members.
  scopes: ['customers:read', 'users:read'],
  subscriptions: [...CONTACT_EVENTS],
  permissions: [
    { action: PERMISSIONS.teamView, label: 'View teams and Operation settings', group },
    { action: PERMISSIONS.statusView, label: 'View team statuses', group },
    { action: PERMISSIONS.taskView, label: 'View tasks, their history, templates and tags', group },
    { action: PERMISSIONS.triageView, label: 'View triage requests', group },
    { action: PERMISSIONS.projectView, label: 'View projects', group },
    { action: PERMISSIONS.milestoneView, label: 'View milestones', group },
    { action: PERMISSIONS.cycleView, label: 'View cycles', group },
    { action: PERMISSIONS.noteView, label: 'View notes', group },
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
  permissionSets: [
    { key: 'viewer', label: 'Operation viewer', description: 'Sees everything', permissions: VIEW },
    {
      key: 'member',
      label: 'Operation member',
      description: 'Works on tasks, sends triage requests and writes notes',
      permissions: MEMBER,
    },
    {
      key: 'lead',
      label: 'Team lead',
      description: 'Runs teams: members, statuses, projects, cycles and triage',
      permissions: LEAD,
    },
    {
      key: 'admin',
      label: 'Operation admin',
      description: 'Everything, including creating and deleting teams and the settings',
      permissions: Object.values(PERMISSIONS),
    },
  ],
  activityTypes: [
    { type: EVENTS.taskCreated, label: 'Task created', icon: 'IconChecklist', color: '#2563eb' },
    {
      type: EVENTS.projectCreated,
      label: 'Project started',
      icon: 'IconBriefcase',
      color: '#7c3aed',
    },
    { type: EVENTS.triageCreated, label: 'Request sent', icon: 'IconMessage', color: '#d97706' },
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
    { type: EVENTS.projectCreated, label: 'Project created', subject: 'customer' },
    { type: EVENTS.projectCompleted, label: 'Project completed' },
    { type: EVENTS.milestoneReached, label: 'Milestone reached' },
    { type: EVENTS.teamWorkCompleted, label: 'Team work completed' },
  ],
  actions: actionDefinitions,
  // "Sign in with erxes" for standalone Operation: core sends codes only here.
  ...(config.standalone && {
    oauth: { redirectUris: [`${config.standalone.url}/auth/callback`] },
  }),
} satisfies PluginManifest;
