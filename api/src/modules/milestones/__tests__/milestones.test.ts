import { call } from '@orpc/server';
import { describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/core.ts';
import { EVENTS } from '#/events.ts';
import { STATUS_TYPES } from '#/db/schema.ts';
import { router } from '#/router.ts';
import { as, eventsOf, memberOf, newOrg, signalsOf } from '#/test/helpers.ts';

const setup = async () => {
  const lead = memberOf(newOrg(), 'lead');
  const team = await call(router.teams.create, { name: 'Launch' }, as(lead));
  const project = await call(router.projects.create, { name: 'v2', teamIds: [team.id] }, as(lead));
  const statuses = await call(router.statuses.list, { teamId: team.id }, as(lead));
  const status = (type: number) => statuses.find((candidate) => candidate.type === type)?.id;

  return { lead, team, project, status };
};

describe('milestones', () => {
  it('creates, renames and lists a project’s milestones newest first', async () => {
    const { lead, project } = await setup();

    const beta = await call(
      router.milestones.create,
      { projectId: project.id, name: 'Beta', targetDate: new Date('2027-01-15') },
      as(lead),
    );

    const launch = await call(
      router.milestones.create,
      { projectId: project.id, name: 'Launch' },
      as(lead),
    );

    await call(router.milestones.update, { id: beta.id, name: 'Public beta' }, as(lead));

    const { items } = await call(router.milestones.list, { projectId: project.id }, as(lead));

    expect(items.map((item) => item.name)).toEqual(['Launch', 'Public beta']);
    expect(
      (await call(router.milestones.list, { projectId: project.id, search: 'beta' }, as(lead)))
        .items,
    ).toHaveLength(1);
    expect(await call(router.milestones.get, { id: launch.id }, as(lead))).toMatchObject({
      name: 'Launch',
      targetDate: null,
    });
    expect(await signalsOf(lead.orgId)).toContain(`milestones.${project.id}`);
  });

  it('counts scope per milestone: cancelled out, unestimated as one point', async () => {
    const { lead, team, project, status } = await setup();

    const milestone = await call(
      router.milestones.create,
      { projectId: project.id, name: 'Beta' },
      as(lead),
    );

    const task = (name: string, statusType: number, estimatePoint?: number) =>
      call(
        router.tasks.create,
        {
          teamId: team.id,
          name,
          projectId: project.id,
          milestoneId: milestone.id,
          statusId: status(statusType),
          estimatePoint,
        },
        as(lead),
      );

    await task('Design', STATUS_TYPES.completed, 3);
    await task('Build', STATUS_TYPES.started, 5);
    await task('Docs', STATUS_TYPES.unstarted);
    await task('Dropped', STATUS_TYPES.cancelled, 8);

    expect(await call(router.milestones.progress, { projectId: project.id }, as(lead))).toEqual([
      expect.objectContaining({
        id: milestone.id,
        totalScope: 9,
        totalStartedScope: 5,
        totalCompletedScope: 3,
      }),
    ]);
  });

  it('publishes milestone reached and team work completed when the last task completes', async () => {
    const { lead, team, project, status } = await setup();

    const [early, late] = await Promise.all(
      [
        { name: 'Alpha', targetDate: new Date('2027-01-01') },
        { name: 'GA', targetDate: new Date('2027-06-01') },
      ].map((fields) =>
        call(router.milestones.create, { projectId: project.id, ...fields }, as(lead)),
      ),
    );

    const taskIn = (milestoneId: string | undefined, name: string) =>
      call(
        router.tasks.create,
        { teamId: team.id, name, projectId: project.id, milestoneId },
        as(lead),
      );

    const alpha = await taskIn(early?.id, 'Alpha build');
    const ga = await taskIn(late?.id, 'GA build');
    const done = status(STATUS_TYPES.completed);

    await call(router.tasks.update, { id: alpha.id, statusId: done }, as(lead));

    expect(await eventsOf(lead.orgId, EVENTS.milestoneReached)).toMatchObject([
      { payload: { milestoneId: early?.id, isFirst: true, isLast: false, allReached: false } },
    ]);
    expect(await eventsOf(lead.orgId, EVENTS.teamWorkCompleted)).toEqual([]);

    await call(router.tasks.update, { id: ga.id, statusId: done }, as(lead));

    expect((await eventsOf(lead.orgId, EVENTS.milestoneReached)).at(-1)).toMatchObject({
      payload: { milestoneId: late?.id, isFirst: false, isLast: true, allReached: true },
    });
    expect(await eventsOf(lead.orgId, EVENTS.teamWorkCompleted)).toMatchObject([
      { payload: { teamId: team.id, lastTaskId: ga.id } },
    ]);
    expect(await eventsOf(lead.orgId, EVENTS.projectCompleted)).toHaveLength(1);
  });

  it('removing a milestone keeps its tasks in the project and logs it', async () => {
    const { lead, team, project } = await setup();

    const milestone = await call(
      router.milestones.create,
      { projectId: project.id, name: 'Beta' },
      as(lead),
    );

    const task = await call(
      router.tasks.create,
      { teamId: team.id, name: 'Ship', projectId: project.id, milestoneId: milestone.id },
      as(lead),
    );

    await call(router.milestones.remove, { id: milestone.id }, as(lead));

    expect(await call(router.tasks.get, { id: task.id }, as(lead))).toMatchObject({
      projectId: project.id,
      milestoneId: null,
    });
    expect(
      (await eventsOf(lead.orgId))
        .filter(
          (event) =>
            event.entity_id === project.id && event.type.startsWith('operation.milestone.'),
        )
        .map((event) => [event.type, event.summary]),
    ).toEqual([
      [EVENTS.milestoneCreated, `Added the milestone ${milestone.name}`],
      [EVENTS.milestoneRemoved, `Removed the milestone ${milestone.name}`],
    ]);
    await expect(call(router.milestones.get, { id: milestone.id }, as(lead))).rejects.toMatchObject(
      { code: 'NOT_FOUND' },
    );
  });

  it('needs the milestone permissions to read and change, and hides other organisations’', async () => {
    const { lead, project } = await setup();
    const reader = memberOf(lead.orgId, 'reader', [PERMISSIONS.milestoneView]);

    const milestone = await call(
      router.milestones.create,
      { projectId: project.id, name: 'Beta' },
      as(lead),
    );

    await expect(
      call(router.milestones.create, { projectId: project.id, name: 'Nope' }, as(reader)),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(await call(router.milestones.get, { id: milestone.id }, as(reader))).toMatchObject({
      name: 'Beta',
    });
    await expect(
      call(router.milestones.get, { id: milestone.id }, as(memberOf(lead.orgId, 'none', []))),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(
      call(router.milestones.get, { id: milestone.id }, as(memberOf(newOrg()))),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
