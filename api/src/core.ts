import type { PluginManifest } from '@erxes/core-contract';
import { createCoreClient } from '@erxes/plugin-sdk';
import { ASSISTANT_SKILLS } from '#/assistant.ts';
import { config, PLUGIN } from '#/config.ts';
import { actionDefinitions } from '#/modules/automations/manifest.ts';
import { CONTACT_EVENTS } from '#/modules/contacts/contacts.ts';
import { OBJECTS } from '#/objects.ts';
import { RELATIONS } from '#/relations.ts';
import { TRANSLATIONS } from '#/translations.ts';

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
  tagManage: 'operation.tag.manage',
  settingsManage: 'operation.settings.manage',
  githubManage: 'operation.github.manage',
} as const;

/** Background jobs core runs at `/api/jobs/<name>` (`src/jobs.ts`). */
export const JOBS = {
  cyclesCheck: 'cycles.check',
  /** A webhook GitHub delivered (`modules/github/events.ts`). */
  githubEvent: 'github.event',
  /** A task's issue on GitHub catches up with the task (`modules/github/issues.ts`). */
  githubSync: 'github.sync',
} as const;

/**
 * The records with a timeline in erxes: core's Activity tab on each. An event's `entityType`
 * names the timeline it belongs on, and `entityId` the record.
 */
export const TIMELINES = {
  task: 'operation.task',
  project: 'operation.project',
  cycle: 'operation.cycle',
  triage: 'operation.triage',
} as const;

/** Events the plugin publishes: automations start from them, the timelines show them, and those with `notify` reach inboxes. */
export const EVENTS = {
  taskCreated: 'operation.task.created',
  taskChanged: 'operation.task.changed',
  taskAssigned: 'operation.task.assigned',
  taskUnassigned: 'operation.task.unassigned',
  taskStatusChanged: 'operation.task.status_changed',
  taskCompleted: 'operation.task.completed',
  taskLinked: 'operation.task.linked',
  taskConverted: 'operation.task.converted',
  triageCreated: 'operation.triage.created',
  triageChanged: 'operation.triage.changed',
  triageDeclined: 'operation.triage.declined',
  triageAccepted: 'operation.triage.accepted',
  teamMemberAdded: 'operation.team.member_added',
  projectCreated: 'operation.project.created',
  projectChanged: 'operation.project.changed',
  projectCompleted: 'operation.project.completed',
  milestoneCreated: 'operation.milestone.created',
  milestoneRemoved: 'operation.milestone.removed',
  milestoneReached: 'operation.milestone.reached',
  teamWorkCompleted: 'operation.team.work_completed',
  cycleCreated: 'operation.cycle.created',
  cycleChanged: 'operation.cycle.changed',
  cycleEnded: 'operation.cycle.ended',
  taskGithubLinked: 'operation.task.github_linked',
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
  githubConnected: 'operation.github.connected',
  githubDisconnected: 'operation.github.disconnected',
} as const;

const group = 'Operation';

// The colours of Operation's entries on a timeline, as sales colours its own.
const BLUE = '#3B85F4';
const GREEN = '#27AE60';
const YELLOW = '#F7CE53';
const RED = '#EA475D';
const PURPLE = '#7C3AED';
const GREY = '#888888';

// The bundles an owner adds to a role in one click; each one builds on the one before.
const VIEW = [
  PERMISSIONS.teamView,
  PERMISSIONS.statusView,
  PERMISSIONS.taskView,
  PERMISSIONS.triageView,
  PERMISSIONS.projectView,
  PERMISSIONS.milestoneView,
  PERMISSIONS.cycleView,
];

const MEMBER = [...VIEW, PERMISSIONS.taskCreate, PERMISSIONS.taskUpdate, PERMISSIONS.triageCreate];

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
  translations: TRANSLATIONS,
  version: config.version,
  description: 'Teams, tasks, projects, cycles and triage',
  ui: { remote: 'operation_ui', entry: config.uiEntryUrl },
  // `server.ts` serves the procedures as REST at /api/v1 and their document here.
  api: {
    url: `${config.publicUrl}/api`,
    docs: [{ audience: 'member', path: '/openapi/member.json' }],
  },
  // Events, notifications, live signals and audit go through core's SQL
  // functions, which need no scope. customers:read: core sends customer and
  // company merges and deletions (CONTACT_EVENTS).
  scopes: ['customers:read'],
  jobs: [
    // Hourly, as the old plugin ran it: a team's day ends at its organisation's midnight, so
    // the next hour ends its past cycles and starts the due ones. Retries stop before the next run.
    { name: JOBS.cyclesCheck, cron: '0 * * * *', retry: { attempts: 3, delay: 60, maxDelay: 600 } },
    // GitHub's webhooks and the issue updates Operation sends back; both are safe to repeat.
    { name: JOBS.githubEvent, retry: { attempts: 6, delay: 10, maxDelay: 900 } },
    { name: JOBS.githubSync, retry: { attempts: 6, delay: 10, maxDelay: 900 } },
  ],
  // GitHub calls these at the organisation's own address (`modules/github/public.ts`).
  publicPaths: ['/github'],
  subscriptions: [...CONTACT_EVENTS],
  // Tasks, projects and requests in core's customer filter (`relations.ts`).
  relations: RELATIONS,
  // Tasks and projects take Data Extensions fields members add in core (`objects.ts`).
  objects: OBJECTS,
  permissions: [
    { action: PERMISSIONS.teamView, label: 'View teams and Operation settings', group },
    { action: PERMISSIONS.statusView, label: 'View team statuses', group },
    { action: PERMISSIONS.taskView, label: 'View tasks, templates and tags', group },
    { action: PERMISSIONS.triageView, label: 'View triage requests', group },
    { action: PERMISSIONS.projectView, label: 'View projects', group },
    { action: PERMISSIONS.milestoneView, label: 'View milestones', group },
    { action: PERMISSIONS.cycleView, label: 'View cycles', group },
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
    { action: PERMISSIONS.tagManage, label: 'Create and change tags', group },
    { action: PERMISSIONS.settingsManage, label: 'Change Operation settings', group },
    {
      action: PERMISSIONS.githubManage,
      label: 'Connect GitHub and choose its repositories',
      group,
    },
  ],
  permissionSets: [
    { key: 'viewer', label: 'Operation viewer', description: 'Sees everything', permissions: VIEW },
    {
      key: 'member',
      label: 'Operation member',
      description: 'Works on tasks and sends triage requests',
      permissions: MEMBER,
      // Core's Member role gets it on install, so members can work before an owner edits roles.
      defaultRoles: ['member'],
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
  // Each record's Activity tab in core; notes on it are core's.
  timelines: [
    { type: TIMELINES.task, label: 'Task', permission: PERMISSIONS.taskView },
    { type: TIMELINES.project, label: 'Project', permission: PERMISSIONS.projectView },
    { type: TIMELINES.cycle, label: 'Cycle', permission: PERMISSIONS.cycleView },
    { type: TIMELINES.triage, label: 'Triage request', permission: PERMISSIONS.triageView },
  ],
  activityTypes: [
    { type: EVENTS.taskCreated, label: 'Task created', icon: 'IconChecklist', color: BLUE },
    { type: EVENTS.taskChanged, label: 'Task changed', icon: 'IconFileText', color: GREY },
    {
      type: EVENTS.taskStatusChanged,
      label: 'Status changed',
      icon: 'IconChecklist',
      color: YELLOW,
    },
    { type: EVENTS.taskCompleted, label: 'Task completed', icon: 'IconChecklist', color: GREEN },
    { type: EVENTS.taskAssigned, label: 'Assigned', icon: 'IconUserCheck', color: BLUE },
    { type: EVENTS.taskUnassigned, label: 'Unassigned', icon: 'IconUserCheck', color: GREY },
    { type: EVENTS.taskLinked, label: 'Linked', icon: 'IconUsers', color: BLUE },
    {
      type: EVENTS.taskConverted,
      label: 'Converted to a project',
      icon: 'IconBriefcase',
      color: PURPLE,
    },
    { type: EVENTS.projectCreated, label: 'Project started', icon: 'IconBriefcase', color: PURPLE },
    { type: EVENTS.projectChanged, label: 'Project changed', icon: 'IconFileText', color: GREY },
    {
      type: EVENTS.projectCompleted,
      label: 'Project completed',
      icon: 'IconBriefcase',
      color: GREEN,
    },
    { type: EVENTS.milestoneCreated, label: 'Milestone added', icon: 'IconStar', color: BLUE },
    { type: EVENTS.milestoneRemoved, label: 'Milestone removed', icon: 'IconStar', color: GREY },
    { type: EVENTS.milestoneReached, label: 'Milestone reached', icon: 'IconStar', color: GREEN },
    { type: EVENTS.cycleCreated, label: 'Cycle created', icon: 'IconCalendarEvent', color: BLUE },
    { type: EVENTS.cycleChanged, label: 'Cycle changed', icon: 'IconCalendarEvent', color: GREY },
    { type: EVENTS.cycleEnded, label: 'Cycle ended', icon: 'IconCalendarEvent', color: GREEN },
    { type: EVENTS.triageCreated, label: 'Request sent', icon: 'IconMessage', color: YELLOW },
    { type: EVENTS.triageChanged, label: 'Request changed', icon: 'IconFileText', color: GREY },
    { type: EVENTS.triageDeclined, label: 'Request declined', icon: 'IconMessage', color: RED },
    { type: EVENTS.triageAccepted, label: 'Request accepted', icon: 'IconChecklist', color: GREEN },
    {
      type: EVENTS.taskGithubLinked,
      label: 'Linked on GitHub',
      icon: 'IconBrandGithub',
      color: GREY,
    },
  ],
  notificationKinds: [
    { kind: EVENTS.taskAssigned, label: 'A task is assigned to me' },
    { kind: EVENTS.triageCreated, label: 'A triage request reaches my team' },
    { kind: EVENTS.teamMemberAdded, label: 'I am added to a team' },
  ],
  events: [
    { type: EVENTS.taskCreated, label: 'Task created', subject: 'customer' },
    { type: EVENTS.taskChanged, label: 'Task changed' },
    { type: EVENTS.taskAssigned, label: 'Task assigned' },
    { type: EVENTS.taskUnassigned, label: 'Task unassigned' },
    { type: EVENTS.taskStatusChanged, label: 'Task status changed' },
    { type: EVENTS.taskCompleted, label: 'Task completed' },
    { type: EVENTS.taskLinked, label: 'Customer or company linked to a task', subject: 'customer' },
    { type: EVENTS.taskConverted, label: 'Task converted to a project' },
    { type: EVENTS.triageCreated, label: 'Triage request created', subject: 'customer' },
    { type: EVENTS.triageChanged, label: 'Triage request changed' },
    { type: EVENTS.triageDeclined, label: 'Triage request declined' },
    { type: EVENTS.triageAccepted, label: 'Triage request accepted' },
    { type: EVENTS.teamMemberAdded, label: 'Member added to a team' },
    { type: EVENTS.projectCreated, label: 'Project created', subject: 'customer' },
    { type: EVENTS.projectChanged, label: 'Project changed' },
    { type: EVENTS.projectCompleted, label: 'Project completed' },
    { type: EVENTS.milestoneCreated, label: 'Milestone added' },
    { type: EVENTS.milestoneRemoved, label: 'Milestone removed' },
    { type: EVENTS.milestoneReached, label: 'Milestone reached' },
    { type: EVENTS.teamWorkCompleted, label: 'Team work completed' },
    { type: EVENTS.cycleCreated, label: 'Cycle created' },
    { type: EVENTS.cycleChanged, label: 'Cycle changed' },
    { type: EVENTS.cycleEnded, label: 'Cycle ended' },
    { type: EVENTS.taskGithubLinked, label: 'GitHub issue or pull request linked to a task' },
  ],
  actions: actionDefinitions,
  assistant: { skills: ASSISTANT_SKILLS },
} satisfies PluginManifest;
