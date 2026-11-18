import { call } from '@orpc/server';
import { describe, expect, it } from 'vite-plus/test';
import { STATUS_TYPES } from '#/db/schema.ts';
import { dayIn } from '#/modules/progress.ts';
import type { NewTask } from '#/modules/tasks/service.ts';
import { router } from '#/router.ts';
import { as, memberOf, newOrg } from '#/test/helpers.ts';

const DAY = 86_400_000;

/** A running cycle with Bat's 2 points (1 done) and 3 unassigned points. */
const runningCycle = async () => {
  const lead = memberOf(newOrg(), 'lead');
  const team = await call(router.teams.create, { name: 'Core', cycleEnabled: true }, as(lead));
  const statuses = await call(router.statuses.list, { teamId: team.id }, as(lead));
  const done = statuses.find((status) => status.type === STATUS_TYPES.completed)?.id;
  const now = Date.now();

  const cycle = await call(
    router.cycles.create,
    { teamId: team.id, startDate: new Date(now), endDate: new Date(now + 7 * DAY) },
    as(lead),
  );

  const task = (name: string, extra: Omit<NewTask, 'teamId' | 'name'>) =>
    call(router.tasks.create, { teamId: team.id, name, cycleId: cycle.id, ...extra }, as(lead));

  await task('Bat done', { assigneeId: 'bat', statusId: done });
  await task('Bat open', { assigneeId: 'bat' });
  await task('Nobody', { estimatePoint: 3 });

  return { lead, team, cycle };
};

describe('a cycle’s report', () => {
  it('narrows to the unassigned work', async () => {
    const { lead, cycle } = await runningCycle();

    const report = await call(router.cycles.progress, { id: cycle.id, assigneeId: null }, as(lead));

    expect(report.progress).toEqual({
      totalScope: 3,
      totalStartedScope: 0,
      totalCompletedScope: 0,
    });
  });

  it('keeps an ended cycle’s numbers as they froze, in the list and per assignee', async () => {
    const { lead, team, cycle } = await runningCycle();

    await call(router.cycles.end, { id: cycle.id }, as(lead));

    // Bat's open task and the unassigned one moved on; the ended cycle still counts them.
    const [summary] = (await call(router.cycles.summaries, { teamId: team.id }, as(lead))).filter(
      (row) => row.id === cycle.id,
    );

    expect(summary).toEqual({ id: cycle.id, totalScope: 5, startedScope: 0, completedScope: 1 });

    const bat = await call(router.cycles.progress, { id: cycle.id, assigneeId: 'bat' }, as(lead));

    expect(bat.progress).toEqual({ totalScope: 2, totalStartedScope: 0, totalCompletedScope: 1 });
    expect(bat.chart).toBeNull();
  });

  it('tells the organisation’s day, where a chart’s lines stop', async () => {
    const { lead, team, cycle } = await runningCycle();
    const zone = 'Pacific/Kiritimati';

    await call(router.settings.update, { timezone: zone }, as(lead));

    const report = await call(router.cycles.progress, { id: cycle.id }, as(lead));

    expect(report.chart?.today).toBe(dayIn(new Date(), zone));

    const project = await call(
      router.projects.create,
      { name: 'Launch', teamIds: [team.id] },
      as(lead),
    );

    expect((await call(router.projects.chart, { id: project.id }, as(lead))).today).toBe(
      dayIn(new Date(), zone),
    );
  });
});
