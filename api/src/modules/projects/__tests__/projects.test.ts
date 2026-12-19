import { call } from '@orpc/server';
import { describe, expect, it } from 'vite-plus/test';
import { TIMELINES } from '#/core.ts';
import { EVENTS } from '#/events.ts';
import { STATUS_TYPES } from '#/db/schema.ts';
import { router } from '#/router.ts';
import { as, eventsOf, memberOf, newOrg } from '#/test/helpers.ts';

const setup = async () => {
  const lead = memberOf(newOrg(), 'lead');
  const team = await call(router.teams.create, { name: 'Web' }, as(lead));
  const statuses = await call(router.statuses.list, { teamId: team.id }, as(lead));
  const status = (type: number) => statuses.find((candidate) => candidate.type === type)?.id;

  return { lead, team, status };
};

describe('projects', () => {
  it('converts a task once, noting it in the task’s history', async () => {
    const { lead, team } = await setup();
    const task = await call(router.tasks.create, { teamId: team.id, name: 'Redesign' }, as(lead));

    const project = await call(
      router.projects.create,
      { name: 'Redesign', teamIds: [team.id], convertedFromId: task.id },
      as(lead),
    );

    expect(await call(router.projects.convertedFrom, { taskId: task.id }, as(lead))).toMatchObject({
      id: project.id,
    });
    await expect(
      call(
        router.projects.create,
        { name: 'Again', teamIds: [team.id], convertedFromId: task.id },
        as(lead),
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
    expect((await eventsOf(lead.orgId, EVENTS.taskConverted))[0]).toMatchObject({
      entity_type: TIMELINES.task,
      entity_id: task.id,
      payload: { projectId: project.id },
    });
  });

  it('refuses to delete a project with tasks, or let a team with tasks leave', async () => {
    const { lead, team } = await setup();
    const other = await call(router.teams.create, { name: 'Mobile' }, as(lead));

    const project = await call(
      router.projects.create,
      { name: 'Launch', teamIds: [team.id, other.id] },
      as(lead),
    );

    await call(
      router.tasks.create,
      { teamId: team.id, name: 'x', projectId: project.id },
      as(lead),
    );

    await expect(call(router.projects.remove, { id: project.id }, as(lead))).rejects.toMatchObject({
      code: 'CONFLICT',
    });
    await expect(
      call(router.projects.update, { id: project.id, teamIds: [other.id] }, as(lead)),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });

    const updated = await call(
      router.projects.update,
      { id: project.id, teamIds: [team.id] },
      as(lead),
    );

    expect(updated.teamIds).toEqual([team.id]);
  });

  it('adds up scope: estimates, 1 without one, cancelled left out', async () => {
    const { lead, team, status } = await setup();

    const project = await call(
      router.projects.create,
      { name: 'Launch', teamIds: [team.id] },
      as(lead),
    );

    const add = (statusType: number, estimatePoint?: number) =>
      call(
        router.tasks.create,
        {
          teamId: team.id,
          name: 'x',
          projectId: project.id,
          statusId: status(statusType),
          estimatePoint,
          assigneeId: 'dev',
        },
        as(lead),
      );

    await add(STATUS_TYPES.started, 3);
    await add(STATUS_TYPES.completed);
    await add(STATUS_TYPES.unstarted, 0);
    await add(STATUS_TYPES.cancelled, 8);

    const progress = await call(router.projects.progress, { id: project.id }, as(lead));

    expect(progress.total).toEqual({ totalScope: 5, totalStartedScope: 3, totalCompletedScope: 1 });
    expect(progress.byAssignee).toEqual([
      { assigneeId: 'dev', totalScope: 5, totalStartedScope: 3, totalCompletedScope: 1 },
    ]);
    expect(progress.byTeam[0]).toMatchObject({ teamId: team.id, totalScope: 5 });

    const chart = await call(router.projects.chart, { id: project.id }, as(lead));

    expect(chart.totalScope).toBe(5);
    expect(chart.chartData.length).toBeGreaterThanOrEqual(7);
    expect(chart.chartData.at(-1)).toMatchObject({ started: 3, completed: 1 });
  });

  it('publishes completion when its last open task completes, and lists active projects', async () => {
    const { lead, team, status } = await setup();

    const project = await call(
      router.projects.create,
      { name: 'Launch', teamIds: [team.id] },
      as(lead),
    );

    const [first, second] = await Promise.all(
      ['Build', 'Ship'].map((name) =>
        call(router.tasks.create, { teamId: team.id, name, projectId: project.id }, as(lead)),
      ),
    );

    const done = status(STATUS_TYPES.completed);

    await call(router.tasks.update, { id: first?.id ?? '', statusId: done }, as(lead));
    expect(await eventsOf(lead.orgId, EVENTS.projectCompleted)).toEqual([]);

    await call(router.tasks.update, { id: second?.id ?? '', statusId: done }, as(lead));
    await call(router.tasks.update, { id: second?.id ?? '', name: 'Shipped' }, as(lead));

    expect(await eventsOf(lead.orgId, EVENTS.projectCompleted)).toMatchObject([
      { payload: { projectId: project.id, lastTaskId: second?.id } },
    ]);

    await call(
      router.projects.update,
      { id: project.id, status: STATUS_TYPES.completed },
      as(lead),
    );
    await call(router.projects.update, { id: project.id, name: 'Launched' }, as(lead));
    expect((await call(router.projects.list, { active: true }, as(lead))).items).toEqual([]);
    expect(
      (await call(router.projects.list, { active: true, keepId: project.id }, as(lead))).items,
    ).toHaveLength(1);
    expect((await call(router.projects.list, { mine: true }, as(lead))).items).toHaveLength(1);
  });

  it('keeps milestones per project; deleting one keeps its tasks', async () => {
    const { lead, team, status } = await setup();

    const project = await call(
      router.projects.create,
      { name: 'Launch', teamIds: [team.id] },
      as(lead),
    );

    const milestone = await call(
      router.milestones.create,
      { projectId: project.id, name: 'Beta' },
      as(lead),
    );

    const task = await call(
      router.tasks.create,
      {
        teamId: team.id,
        name: 'x',
        projectId: project.id,
        milestoneId: milestone.id,
        statusId: status(STATUS_TYPES.completed),
      },
      as(lead),
    );

    expect(
      await call(router.milestones.progress, { projectId: project.id }, as(lead)),
    ).toMatchObject([{ id: milestone.id, totalScope: 1, totalCompletedScope: 1 }]);

    // A task leaving the project leaves its milestone.
    const outside = await call(router.tasks.update, { id: task.id, projectId: null }, as(lead));

    expect(outside.milestoneId).toBeNull();

    await call(
      router.tasks.update,
      { id: task.id, projectId: project.id, milestoneId: milestone.id },
      as(lead),
    );
    await call(router.milestones.remove, { id: milestone.id }, as(lead));

    expect(await call(router.tasks.get, { id: task.id }, as(lead))).toMatchObject({
      projectId: project.id,
      milestoneId: null,
    });
  });
});
