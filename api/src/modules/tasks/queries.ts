import { and, eq, gte, lte, max } from 'drizzle-orm';
import type { Tx } from '#/db/client.ts';
import { cycles, milestones, projects, tasks, teams } from '#/db/schema.ts';
import { notFound, refused } from '#/orpc.ts';
import { firstStatusOf, getStatus } from '#/modules/statuses/statuses.ts';

export const getTask = async (tx: Tx, id: string) => {
  const [task] = await tx.select().from(tasks).where(eq(tasks.id, id));

  if (!task) throw notFound('task');

  return task;
};

/** The next number in a team. Locks the team row, so two tasks never share one. */
export const nextNumber = async (tx: Tx, teamId: string) => {
  await tx.select({ id: teams.id }).from(teams).where(eq(teams.id, teamId)).for('update');

  const [row] = await tx
    .select({ number: max(tasks.number) })
    .from(tasks)
    .where(eq(tasks.teamId, teamId));

  return (row?.number ?? 0) + 1;
};

export const statusFor = async (
  tx: Tx,
  teamId: string,
  statusId: string | undefined,
  type: number,
) => {
  if (!statusId) {
    const status = await firstStatusOf(tx, teamId, type);

    if (!status) throw refused('The team has no status for new tasks');

    return status;
  }

  const status = await getStatus(tx, statusId);

  if (status.teamId !== teamId) throw refused("The status isn't one of the team's");

  return status;
};

export const checkProject = async (
  tx: Tx,
  projectId: string | null | undefined,
  teamId: string,
) => {
  if (!projectId) return;

  const [project] = await tx
    .select({ teamIds: projects.teamIds })
    .from(projects)
    .where(eq(projects.id, projectId));

  if (!project) throw notFound('project');

  if (!project.teamIds.includes(teamId)) throw refused("The task's team isn't in the project");
};

export const checkCycle = async (tx: Tx, cycleId: string | null | undefined, teamId: string) => {
  if (!cycleId) return;

  const [cycle] = await tx
    .select({ teamId: cycles.teamId, isCompleted: cycles.isCompleted })
    .from(cycles)
    .where(eq(cycles.id, cycleId));

  if (!cycle) throw notFound('cycle');

  if (cycle.teamId !== teamId) throw refused("The cycle isn't the team's");

  if (cycle.isCompleted) throw refused("A completed cycle can't take tasks");
};

export const checkMilestone = async (
  tx: Tx,
  milestoneId: string | null | undefined,
  projectId: string | null | undefined,
) => {
  if (!milestoneId) return;

  const [milestone] = await tx
    .select({ projectId: milestones.projectId })
    .from(milestones)
    .where(eq(milestones.id, milestoneId));

  if (!milestone) throw notFound('milestone');

  if (milestone.projectId !== projectId) throw refused("The milestone isn't in the task's project");
};

/** The team's open cycle whose dates hold `day`, if any. */
export const openCycleOn = async (tx: Tx, teamId: string, day: Date) => {
  const [cycle] = await tx
    .select({ id: cycles.id })
    .from(cycles)
    .where(
      and(
        eq(cycles.teamId, teamId),
        eq(cycles.isCompleted, false),
        lte(cycles.startDate, day),
        gte(cycles.endDate, day),
      ),
    )
    .limit(1);

  return cycle;
};
