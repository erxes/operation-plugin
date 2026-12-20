import type { InferClientInputs, InferClientOutputs } from '@orpc/client';
import type { Client } from '@operation/api';

type Outputs = InferClientOutputs<Client>;

type Inputs = InferClientInputs<Client>;

export type Team = Outputs['teams']['list'][number];

export type Status = Outputs['statuses']['list'][number];

export type Task = Outputs['tasks']['get'];

export type TaskFilter = Omit<Inputs['tasks']['list'], 'cursor' | 'limit'>;

export type TaskPage = Outputs['tasks']['list'];

/** The timeline's tasks in a window of days. */
export type TaskSchedule = Outputs['tasks']['schedule'];

export type TaskImportRow = Inputs['tasks']['import']['rows'][number];

export type ProjectImportRow = Inputs['projects']['import']['rows'][number];

export type BulkTaskChanges = Inputs['tasks']['updateMany']['changes'];

export type TaskChanges = Omit<Inputs['tasks']['update'], 'id'>;

/** A task's relation, from its own side: blocks, blocked by, related, duplicate of or by. */
export type TaskRelation = Outputs['tasks']['relations'][number];

export type Project = Outputs['projects']['get'];

export type ProjectSummary = Outputs['projects']['list']['items'][number];

export type ProjectChanges = Omit<Inputs['projects']['update'], 'id'>;

export type ProjectUpdate = Outputs['projects']['updates'][number];

export type Initiative = Outputs['initiatives']['get'];

export type InitiativeChanges = Omit<Inputs['initiatives']['update'], 'id'>;

export type MilestoneProgress = Outputs['milestones']['progress'][number];

export type Cycle = Outputs['cycles']['get'];

export type CycleSummary = Outputs['cycles']['summaries'][number];

export type CycleChanges = Omit<Inputs['cycles']['update'], 'id'>;

export type Tag = Outputs['tags']['list'][number];

export type Template = Outputs['templates']['get'];

export type Progress = Outputs['projects']['progress']['total'];

export type ProgressChart = Outputs['projects']['chart'];

export type CycleProgress = Outputs['cycles']['progress'];

export type GitHubSettings = Outputs['github']['get'];

export type GitHubRepo = GitHubSettings['repos'][number];

export type GitHubLinks = Outputs['github']['taskLinks'];

export type GitHubLink = GitHubLinks['links'][number];

/** As in api/src/db/schema.ts; lists show them in this order. */
export const STATUS_TYPES = {
  started: 1,
  unstarted: 2,
  backlog: 3,
  completed: 4,
  cancelled: 5,
  /** A request waiting to be accepted or declined; triage's own status, out of lists and boards. */
  triage: 6,
} as const;

/** Done or cancelled: nothing left to do, so lists fade it and drop its due date. */
export const isClosed = (statusType: number) =>
  statusType === STATUS_TYPES.completed || statusType === STATUS_TYPES.cancelled;

export const STATUS_TYPE_ORDER: number[] = [
  STATUS_TYPES.backlog,
  STATUS_TYPES.unstarted,
  STATUS_TYPES.started,
  STATUS_TYPES.completed,
  STATUS_TYPES.cancelled,
];

export const STATUS_TYPE_LABELS: Record<number, [key: string, english: string]> = {
  [STATUS_TYPES.backlog]: ['status-backlog', 'Backlog'],
  [STATUS_TYPES.unstarted]: ['status-unstarted', 'Todo'],
  [STATUS_TYPES.started]: ['status-started', 'In progress'],
  [STATUS_TYPES.completed]: ['status-completed', 'Done'],
  [STATUS_TYPES.cancelled]: ['status-cancelled', 'Cancelled'],
  [STATUS_TYPES.triage]: ['status-triage', 'Triage'],
};

/** A project's status is a status type; these are its colours. */
export const STATUS_TYPE_COLORS: Record<number, string> = {
  [STATUS_TYPES.backlog]: '#8B8D98',
  [STATUS_TYPES.unstarted]: '#64748B',
  [STATUS_TYPES.started]: '#F59E0B',
  [STATUS_TYPES.completed]: '#16A34A',
  [STATUS_TYPES.cancelled]: '#DC2626',
  [STATUS_TYPES.triage]: '#F97316',
};

/** 0 none, 1 urgent, 2 high, 3 medium, 4 low. */
export const PRIORITIES: [value: number, key: string, english: string][] = [
  [0, 'priority-none', 'No priority'],
  [1, 'priority-urgent', 'Urgent'],
  [2, 'priority-high', 'High'],
  [3, 'priority-medium', 'Medium'],
  [4, 'priority-low', 'Low'],
];

export const ESTIMATE_TYPES = { notInUse: 1, linear: 2, fibonacci: 3, exponential: 4 } as const;

/** The points a team's estimate scale offers. */
export const ESTIMATE_POINTS: Record<number, number[]> = {
  [ESTIMATE_TYPES.notInUse]: [],
  [ESTIMATE_TYPES.linear]: [1, 2, 3, 4, 5],
  [ESTIMATE_TYPES.fibonacci]: [1, 2, 3, 5, 8],
  [ESTIMATE_TYPES.exponential]: [1, 2, 4, 8, 16],
};

export type TimeEntry = Outputs['time']['entries']['items'][number];

export type TimeReport = Outputs['time']['report'];

export type Recurrence = NonNullable<Outputs['tasks']['recurrence']>;

export type Insights = Outputs['tasks']['insights'];
