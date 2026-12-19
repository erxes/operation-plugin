import type { Project } from './types.ts';

// A project's own status and health, as in api/src/db/projectStatus.ts.

export type ProjectStatus = Project['status'];

export type Health = NonNullable<Project['health']>;

export const PROJECT_STATUSES = {
  started: 1,
  planned: 2,
  backlog: 3,
  completed: 4,
  cancelled: 5,
  paused: 6,
} as const satisfies Record<string, ProjectStatus>;

/** The API's list order: what needs eyes first. */
export const PROJECT_STATUS_ORDER: ProjectStatus[] = [
  PROJECT_STATUSES.started,
  PROJECT_STATUSES.paused,
  PROJECT_STATUSES.planned,
  PROJECT_STATUSES.backlog,
  PROJECT_STATUSES.completed,
  PROJECT_STATUSES.cancelled,
];

/** A picker's order: a project's life from idea to end. */
export const PROJECT_STATUS_PICK_ORDER: ProjectStatus[] = [
  PROJECT_STATUSES.backlog,
  PROJECT_STATUSES.planned,
  PROJECT_STATUSES.started,
  PROJECT_STATUSES.paused,
  PROJECT_STATUSES.completed,
  PROJECT_STATUSES.cancelled,
];

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, [key: string, english: string]> = {
  [PROJECT_STATUSES.backlog]: ['project-status-backlog', 'Backlog'],
  [PROJECT_STATUSES.planned]: ['project-status-planned', 'Planned'],
  [PROJECT_STATUSES.started]: ['project-status-started', 'In progress'],
  [PROJECT_STATUSES.paused]: ['project-status-paused', 'Paused'],
  [PROJECT_STATUSES.completed]: ['project-status-completed', 'Completed'],
  [PROJECT_STATUSES.cancelled]: ['project-status-cancelled', 'Cancelled'],
};

export const PROJECT_STATUS_COLORS: Record<ProjectStatus, string> = {
  [PROJECT_STATUSES.backlog]: '#8B8D98',
  [PROJECT_STATUSES.planned]: '#64748B',
  [PROJECT_STATUSES.started]: '#F59E0B',
  [PROJECT_STATUSES.paused]: '#6366F1',
  [PROJECT_STATUSES.completed]: '#16A34A',
  [PROJECT_STATUSES.cancelled]: '#DC2626',
};

export const isProjectStatus = (value: number): value is ProjectStatus =>
  PROJECT_STATUS_ORDER.some((status) => status === value);

/** Completed or cancelled: lists fade it and drop its target date. */
export const isProjectClosed = (status: ProjectStatus) =>
  status === PROJECT_STATUSES.completed || status === PROJECT_STATUSES.cancelled;

export const HEALTHS: Health[] = ['onTrack', 'atRisk', 'offTrack'];

export const HEALTH_LABELS: Record<Health, [key: string, english: string]> = {
  onTrack: ['health-on-track', 'On track'],
  atRisk: ['health-at-risk', 'At risk'],
  offTrack: ['health-off-track', 'Off track'],
};

/** Theme tokens, so the marks follow light and dark. */
export const HEALTH_COLORS: Record<Health, string> = {
  onTrack: 'var(--color-success)',
  atRisk: 'var(--color-warning)',
  offTrack: 'var(--color-destructive)',
};
