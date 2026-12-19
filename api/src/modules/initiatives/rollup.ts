import { eq, inArray, notInArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { Progress } from '#/db/columns.ts';
import type { Tx } from '#/db/client.ts';
import { initiativeProjects } from '#/db/planning.ts';
import { HEALTHS, PROJECT_STATUSES } from '#/db/projectStatus.ts';
import { projects, tasks } from '#/db/schema.ts';
import { totals } from '#/modules/progress.ts';

// An initiative is as far along as its projects' tasks and as healthy as its worst open project.

export const Rollup = z.object({
  projectCount: z.number(),
  completedProjectCount: z.number(),
  health: z.enum(HEALTHS).nullable(),
  progress: Progress,
});

export type Rollup = z.infer<typeof Rollup>;

const NONE: Rollup = {
  projectCount: 0,
  completedProjectCount: 0,
  health: null,
  progress: { totalScope: 0, totalStartedScope: 0, totalCompletedScope: 0 },
};

/** Off track outranks at risk, which outranks on track. */
const severity = sql<number>`max(case ${projects.health} when 'offTrack' then 3 when 'atRisk' then 2 when 'onTrack' then 1 end) filter (where ${notInArray(projects.status, [PROJECT_STATUSES.completed, PROJECT_STATUSES.cancelled])})`;

const HEALTH_OF = { 3: 'offTrack', 2: 'atRisk', 1: 'onTrack' } as const;

const isRank = (value: number | null): value is keyof typeof HEALTH_OF =>
  value === 1 || value === 2 || value === 3;

/** Each initiative's rollup by id; one without projects has none. */
export const rollupsOf = async (tx: Tx, ids: string[]) => {
  const byId = new Map<string, Rollup>(ids.map((id) => [id, structuredClone(NONE)]));

  if (ids.length === 0) return byId;

  const [counts, scopes] = await Promise.all([
    tx
      .select({
        id: initiativeProjects.initiativeId,
        projectCount: sql<number>`count(*)::int`,
        completedProjectCount: sql<number>`(count(*) filter (where ${eq(projects.status, PROJECT_STATUSES.completed)}))::int`,
        severity,
      })
      .from(initiativeProjects)
      .innerJoin(projects, eq(projects.id, initiativeProjects.projectId))
      .where(inArray(initiativeProjects.initiativeId, ids))
      .groupBy(initiativeProjects.initiativeId),
    tx
      .select({ id: initiativeProjects.initiativeId, ...totals })
      .from(initiativeProjects)
      .innerJoin(tasks, eq(tasks.projectId, initiativeProjects.projectId))
      .where(inArray(initiativeProjects.initiativeId, ids))
      .groupBy(initiativeProjects.initiativeId),
  ]);

  for (const { id, severity: rank, ...count } of counts) {
    const rollup = byId.get(id);

    if (rollup) Object.assign(rollup, count, { health: isRank(rank) ? HEALTH_OF[rank] : null });
  }

  for (const { id, ...progress } of scopes) {
    const rollup = byId.get(id);

    if (rollup) rollup.progress = progress;
  }

  return byId;
};
