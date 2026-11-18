import { call } from '@orpc/server';
import { describe, expect, it } from 'vite-plus/test';
import { router } from '#/router.ts';
import { anOrganisation } from '#/test/fixtures.ts';
import { as } from '#/test/helpers.ts';

describe('removing a cycle or a milestone', () => {
  it('keeps its tasks, without it', async () => {
    const a = await anOrganisation();
    const own = as(a.lead);

    const inCycle = await call(
      router.tasks.create,
      { teamId: a.team.id, name: 'Planned', cycleId: a.cycle.id },
      own,
    );

    await call(router.cycles.remove, { id: a.cycle.id }, own);
    await call(router.milestones.remove, { id: a.milestone.id }, own);

    expect(await call(router.tasks.get, { id: inCycle.id }, own)).toMatchObject({ cycleId: null });
    expect(await call(router.tasks.get, { id: a.task.id }, own)).toMatchObject({
      projectId: a.project.id,
      milestoneId: null,
    });
  });
});

describe('an update that changes nothing', () => {
  it('is refused with 400, for every record', async () => {
    const a = await anOrganisation();
    const own = as(a.lead);

    const outcomes = await Promise.all(
      [
        call(router.teams.update, { id: a.team.id }, own),
        call(router.statuses.update, { id: a.status.id }, own),
        call(router.tasks.update, { id: a.task.id }, own),
        call(router.tasks.updateMany, { ids: [a.task.id], changes: {} }, own),
        call(router.triages.update, { id: a.triage.id }, own),
        call(router.projects.update, { id: a.project.id }, own),
        call(router.milestones.update, { id: a.milestone.id }, own),
        call(router.cycles.update, { id: a.cycle.id }, own),
        call(router.templates.update, { id: a.template.id }, own),
        call(router.tags.update, { id: a.tag.id }, own),
      ].map((pending) =>
        pending.then(
          () => 'answered',
          (error: unknown) => (error instanceof Error ? error.message : error),
        ),
      ),
    );

    expect(outcomes).toEqual(Array.from({ length: 10 }, () => 'Nothing to change'));
  });
});
