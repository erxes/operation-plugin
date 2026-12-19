// A project's own status and health, as Linear has them (`schema.ts` projects, `planning.ts`).

/**
 * A project's status, as Linear's: its own, not a team's. The first five share their numbers with
 * the status types, so a project reads like its tasks; paused is a project's only.
 */
export const PROJECT_STATUSES = {
  started: 1,
  planned: 2,
  backlog: 3,
  completed: 4,
  cancelled: 5,
  paused: 6,
} as const;

/** How a project is going, as its latest update says. */
export const HEALTHS = ['onTrack', 'atRisk', 'offTrack'] as const;

export type ProjectStatus = (typeof PROJECT_STATUSES)[keyof typeof PROJECT_STATUSES];
