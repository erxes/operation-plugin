import { call } from '@orpc/server';
import { describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/core.ts';
import { EVENTS } from '#/events.ts';
import { STATUS_TYPES } from '#/db/schema.ts';
import { router } from '#/router.ts';
import { as, eventsOf, memberOf, newOrg, signalsOf } from '#/test/helpers.ts';

const setup = async () => {
  const orgId = newOrg();
  const lead = memberOf(orgId, 'lead');
  const team = await call(router.teams.create, { name: 'Platform', memberIds: ['dev'] }, as(lead));
  const statuses = await call(router.statuses.list, { teamId: team.id }, as(lead));
  const done = statuses.find((status) => status.type === STATUS_TYPES.completed);

  if (!done) throw new Error('no completed status');

  const create = (name: string) => call(router.tasks.create, { teamId: team.id, name }, as(lead));

  const tasks = [await create('Login'), await create('Sign-up'), await create('Reset')];

  return { orgId, lead, team, done, tasks };
};

describe('tasks.updateMany', () => {
  it('changes every task at once, with history, events and live signals', async () => {
    const { orgId, lead, done, tasks } = await setup();
    const [first, second, third] = tasks;

    if (!first || !second || !third) throw new Error('no tasks');

    const updated = await call(
      router.tasks.updateMany,
      {
        ids: [first.id, second.id],
        changes: { statusId: done.id, priority: 1, assigneeId: 'dev' },
      },
      as(lead),
    );

    expect(updated.map((task) => task.id).toSorted()).toEqual([first.id, second.id].toSorted());
    expect(updated.every((task) => task.statusType === STATUS_TYPES.completed)).toBe(true);
    expect(updated.every((task) => task.priority === 1 && task.assigneeId === 'dev')).toBe(true);
    expect(updated.every((task) => task.statusChangedAt !== null)).toBe(true);

    const untouched = await call(router.tasks.get, { id: third.id }, as(lead));

    expect(untouched).toMatchObject({ priority: 0, assigneeId: null });

    const timeline = (await eventsOf(orgId)).filter((event) => event.entity_id === first.id);

    expect(timeline.map((event) => event.type)).toEqual([
      EVENTS.taskCreated,
      EVENTS.taskChanged,
      EVENTS.taskAssigned,
      EVENTS.taskStatusChanged,
      EVENTS.taskCompleted,
    ]);
    expect(timeline[1]?.payload).toMatchObject({ field: 'priority', before: 0, after: 1 });

    expect(await eventsOf(orgId, EVENTS.taskAssigned)).toHaveLength(2);
    expect(await eventsOf(orgId, EVENTS.taskStatusChanged)).toHaveLength(2);
    expect(await signalsOf(orgId)).toContain(`task.${second.id}`);
  });

  it('refuses a project the tasks’ team is not in', async () => {
    const { lead, tasks } = await setup();
    const other = await call(router.teams.create, { name: 'Design' }, as(lead));

    const project = await call(
      router.projects.create,
      { name: 'Elsewhere', teamIds: [other.id] },
      as(lead),
    );

    await expect(
      call(
        router.tasks.updateMany,
        { ids: tasks.map((task) => task.id), changes: { projectId: project.id } },
        as(lead),
      ),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('refuses a milestone for tasks the change takes out of its project', async () => {
    const { lead, team, tasks } = await setup();
    const [first] = tasks;

    if (!first) throw new Error('no tasks');

    const project = await call(
      router.projects.create,
      { name: 'Checkout', teamIds: [team.id] },
      as(lead),
    );

    const milestone = await call(
      router.milestones.create,
      { projectId: project.id, name: 'Beta' },
      as(lead),
    );

    await call(
      router.tasks.update,
      { id: first.id, projectId: project.id, milestoneId: milestone.id },
      as(lead),
    );

    await expect(
      call(
        router.tasks.updateMany,
        { ids: [first.id], changes: { projectId: null, milestoneId: milestone.id } },
        as(lead),
      ),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('shows another organisation nothing to change', async () => {
    const { lead, tasks } = await setup();
    const stranger = memberOf(newOrg());
    const ids = tasks.map((task) => task.id);

    expect(
      await call(router.tasks.updateMany, { ids, changes: { priority: 2 } }, as(stranger)),
    ).toEqual([]);

    const [first] = (await call(router.tasks.list, {}, as(lead))).items;

    expect(first?.priority).toBe(0);
  });

  it('refuses a member without the update permission', async () => {
    const { orgId, tasks } = await setup();
    const reader = memberOf(orgId, 'reader', [PERMISSIONS.taskCreate]);

    await expect(
      call(
        router.tasks.updateMany,
        { ids: tasks.map((task) => task.id), changes: { priority: 2 } },
        as(reader),
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});
