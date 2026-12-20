import type { PluginManifest } from '@erxes/core-contract';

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
  taskArchived: 'operation.task.archived',
  taskRestored: 'operation.task.restored',
  taskRelated: 'operation.task.related',
  taskUnrelated: 'operation.task.unrelated',
  triageCreated: 'operation.triage.created',
  triageDeclined: 'operation.triage.declined',
  triageAccepted: 'operation.triage.accepted',
  teamMemberAdded: 'operation.team.member_added',
  projectCreated: 'operation.project.created',
  projectChanged: 'operation.project.changed',
  projectCompleted: 'operation.project.completed',
  projectUpdatePosted: 'operation.project.update_posted',
  projectUpdateDue: 'operation.project.update_due',
  milestoneCreated: 'operation.milestone.created',
  milestoneRemoved: 'operation.milestone.removed',
  milestoneReached: 'operation.milestone.reached',
  teamWorkCompleted: 'operation.team.work_completed',
  cycleCreated: 'operation.cycle.created',
  cycleChanged: 'operation.cycle.changed',
  cycleEnded: 'operation.cycle.ended',
  taskGithubLinked: 'operation.task.github_linked',
  timeLogged: 'operation.time.logged',
  taskDueSoon: 'operation.task.due_soon',
  taskOverdue: 'operation.task.overdue',
} as const;

// The colours of Operation's entries on a timeline, as sales colours its own.
const BLUE = '#3B85F4';
const GREEN = '#27AE60';
const YELLOW = '#F7CE53';
const RED = '#EA475D';
const PURPLE = '#7C3AED';
const GREY = '#888888';

/** How each event shows on a timeline (the manifest's `activityTypes`). */
export const ACTIVITY_TYPES = [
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
  { type: EVENTS.taskArchived, label: 'Task archived', icon: 'IconArchive', color: GREY },
  { type: EVENTS.taskRestored, label: 'Task restored', icon: 'IconArchive', color: BLUE },
  { type: EVENTS.taskRelated, label: 'Task linked', icon: 'IconLink', color: BLUE },
  { type: EVENTS.taskUnrelated, label: 'Task unlinked', icon: 'IconLink', color: GREY },
  { type: EVENTS.projectCreated, label: 'Project started', icon: 'IconBriefcase', color: PURPLE },
  { type: EVENTS.projectChanged, label: 'Project changed', icon: 'IconFileText', color: GREY },
  {
    type: EVENTS.projectCompleted,
    label: 'Project completed',
    icon: 'IconBriefcase',
    color: GREEN,
  },
  {
    type: EVENTS.projectUpdatePosted,
    label: 'Project update',
    icon: 'IconHeartbeat',
    color: BLUE,
  },
  {
    type: EVENTS.projectUpdateDue,
    label: 'Project update due',
    icon: 'IconHeartbeat',
    color: YELLOW,
  },
  { type: EVENTS.milestoneCreated, label: 'Milestone added', icon: 'IconStar', color: BLUE },
  { type: EVENTS.milestoneRemoved, label: 'Milestone removed', icon: 'IconStar', color: GREY },
  { type: EVENTS.milestoneReached, label: 'Milestone reached', icon: 'IconStar', color: GREEN },
  { type: EVENTS.cycleCreated, label: 'Cycle created', icon: 'IconCalendarEvent', color: BLUE },
  { type: EVENTS.cycleChanged, label: 'Cycle changed', icon: 'IconCalendarEvent', color: GREY },
  { type: EVENTS.cycleEnded, label: 'Cycle ended', icon: 'IconCalendarEvent', color: GREEN },
  { type: EVENTS.triageCreated, label: 'Request sent', icon: 'IconMessage', color: YELLOW },
  { type: EVENTS.triageDeclined, label: 'Request declined', icon: 'IconMessage', color: RED },
  { type: EVENTS.triageAccepted, label: 'Request accepted', icon: 'IconChecklist', color: GREEN },
  {
    type: EVENTS.taskGithubLinked,
    label: 'Linked on GitHub',
    icon: 'IconBrandGithub',
    color: GREY,
  },
  { type: EVENTS.timeLogged, label: 'Time logged', icon: 'IconClock', color: BLUE },
] satisfies PluginManifest['activityTypes'];

/** Events members can choose to be notified of (the manifest's `notificationKinds`). */
export const NOTIFICATION_KINDS = [
  { kind: EVENTS.taskAssigned, label: 'A task is assigned to me' },
  { kind: EVENTS.taskStatusChanged, label: 'A task I subscribe to changes status' },
  { kind: EVENTS.taskChanged, label: 'A task I subscribe to changes priority' },
  { kind: EVENTS.taskDueSoon, label: 'A task assigned to me is due tomorrow' },
  { kind: EVENTS.taskOverdue, label: 'A task assigned to me is overdue' },
  { kind: EVENTS.triageCreated, label: 'A triage request reaches my team' },
  { kind: EVENTS.triageAccepted, label: 'A request I sent is accepted' },
  { kind: EVENTS.triageDeclined, label: 'A request I sent is declined or a duplicate' },
  { kind: EVENTS.teamMemberAdded, label: 'I am added to a team' },
  { kind: EVENTS.projectUpdatePosted, label: 'A project I lead or am in gets an update' },
  { kind: EVENTS.projectUpdateDue, label: 'A project I lead is due an update' },
] satisfies PluginManifest['notificationKinds'];

/** Every event, for automations (the manifest's `events`). */
export const EVENT_TYPES = [
  { type: EVENTS.taskCreated, label: 'Task created', subject: 'customer' },
  { type: EVENTS.taskChanged, label: 'Task changed' },
  { type: EVENTS.taskAssigned, label: 'Task assigned' },
  { type: EVENTS.taskUnassigned, label: 'Task unassigned' },
  { type: EVENTS.taskStatusChanged, label: 'Task status changed' },
  { type: EVENTS.taskCompleted, label: 'Task completed' },
  { type: EVENTS.taskLinked, label: 'Customer or company linked to a task', subject: 'customer' },
  { type: EVENTS.taskConverted, label: 'Task converted to a project' },
  { type: EVENTS.taskArchived, label: 'Task archived' },
  { type: EVENTS.taskRestored, label: 'Task restored from the archive' },
  { type: EVENTS.taskRelated, label: 'Tasks linked (blocks, related or duplicate)' },
  { type: EVENTS.taskUnrelated, label: 'Tasks unlinked' },
  { type: EVENTS.timeLogged, label: 'Time logged on a task' },
  { type: EVENTS.taskDueSoon, label: 'Task due tomorrow' },
  { type: EVENTS.taskOverdue, label: 'Task overdue: its due day passed' },
  { type: EVENTS.triageCreated, label: 'Triage request created', subject: 'customer' },
  { type: EVENTS.triageDeclined, label: 'Triage request declined' },
  { type: EVENTS.triageAccepted, label: 'Triage request accepted' },
  { type: EVENTS.teamMemberAdded, label: 'Member added to a team' },
  { type: EVENTS.projectCreated, label: 'Project created', subject: 'customer' },
  { type: EVENTS.projectChanged, label: 'Project changed' },
  { type: EVENTS.projectCompleted, label: 'Project completed' },
  { type: EVENTS.projectUpdatePosted, label: 'Project update posted, with its health' },
  { type: EVENTS.projectUpdateDue, label: 'Project update due: none for a week' },
  { type: EVENTS.milestoneCreated, label: 'Milestone added' },
  { type: EVENTS.milestoneRemoved, label: 'Milestone removed' },
  { type: EVENTS.milestoneReached, label: 'Milestone reached' },
  { type: EVENTS.teamWorkCompleted, label: 'Team work completed' },
  { type: EVENTS.cycleCreated, label: 'Cycle created' },
  { type: EVENTS.cycleChanged, label: 'Cycle changed' },
  { type: EVENTS.cycleEnded, label: 'Cycle ended' },
  { type: EVENTS.taskGithubLinked, label: 'GitHub issue or pull request linked to a task' },
] satisfies PluginManifest['events'];
