import type { PluginManifest } from '@erxes/core-contract';
import { createCoreClient } from '@erxes/plugin-sdk';
import { ASSISTANT_SKILLS } from '#/assistant.ts';
import { config, PLUGIN } from '#/config.ts';
import { actionDefinitions } from '#/modules/automations/manifest.ts';
import { CONTACT_EVENTS } from '#/modules/contacts/contacts.ts';
import { ACTIVITY_TYPES, EVENT_TYPES, NOTIFICATION_KINDS } from '#/events.ts';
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
  timeLog: 'operation.time.log',
  timeManage: 'operation.time.manage',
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
  /** Archives each team's tasks closed longer ago than its auto-archive setting (`modules/tasks/archive.ts`). */
  tasksArchive: 'tasks.archive',
  /** Reminds leads of started projects with no update for a week (`modules/projects/updates.ts`). */
  projectUpdatesRemind: 'projects.remind-updates',
  /** Tells assignees of tasks due tomorrow and of those just overdue (`modules/tasks/due.ts`). */
  tasksRemindDue: 'tasks.remind-due',
  /** Makes the copies of repeating tasks due today (`modules/tasks/repeat.ts`). */
  tasksRepeat: 'tasks.repeat',
} as const;

/**
 * The records with a timeline in erxes: core's Activity tab on each. An event's `entityType`
 * names the timeline it belongs on, and `entityId` the record.
 */
export const TIMELINES = {
  task: 'operation.task',
  project: 'operation.project',
  cycle: 'operation.cycle',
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

const MEMBER = [
  ...VIEW,
  PERMISSIONS.taskCreate,
  PERMISSIONS.taskUpdate,
  PERMISSIONS.triageCreate,
  PERMISSIONS.timeLog,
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
  PERMISSIONS.timeManage,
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
    // Daily; a task archived a day late is no harm.
    {
      name: JOBS.tasksArchive,
      cron: '30 3 * * *',
      retry: { attempts: 3, delay: 60, maxDelay: 600 },
    },
    // Monday morning, as Linear asks for weekly updates; the week is in each reminder's dedupe key.
    {
      name: JOBS.projectUpdatesRemind,
      cron: '0 1 * * 1',
      retry: { attempts: 3, delay: 60, maxDelay: 600 },
    },
    // Hourly: each organisation's morning comes at its own hour, and the day is in each
    // reminder's dedupe key, so a member hears once.
    {
      name: JOBS.tasksRemindDue,
      cron: '15 * * * *',
      retry: { attempts: 3, delay: 60, maxDelay: 600 },
    },
    // Hourly, so a repeating task's copy is there soon after its organisation's day starts.
    { name: JOBS.tasksRepeat, cron: '5 * * * *', retry: { attempts: 3, delay: 60, maxDelay: 600 } },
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
    { action: PERMISSIONS.timeLog, label: 'Log time on tasks', group },
    { action: PERMISSIONS.timeManage, label: "Change anyone's logged time", group },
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
  ],
  activityTypes: ACTIVITY_TYPES,
  notificationKinds: NOTIFICATION_KINDS,
  events: EVENT_TYPES,
  actions: actionDefinitions,
  assistant: { skills: ASSISTANT_SKILLS },
} satisfies PluginManifest;
