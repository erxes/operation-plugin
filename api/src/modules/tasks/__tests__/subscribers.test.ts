import { call } from '@orpc/server';
import { describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/core.ts';
import { STATUS_TYPES } from '#/db/schema.ts';
import { EVENTS } from '#/events.ts';
import { router } from '#/router.ts';
import { as, eventsOf, memberOf, newOrg } from '#/test/helpers.ts';

const setup = async () => {
  const orgId = newOrg();
  const lead = memberOf(orgId, 'lead');
  const team = await call(router.teams.create, { name: 'Platform' }, as(lead));
  const statuses = await call(router.statuses.list, { teamId: team.id }, as(lead));
  const started = statuses.find((status) => status.type === STATUS_TYPES.started);

  if (!started) throw new Error('no started status');

  return { orgId, lead, team, started };
};

describe('task subscribers', () => {
  it('subscribes the creator and each assignee', async () => {
    const { lead, team } = await setup();

    const task = await call(
      router.tasks.create,
      { teamId: team.id, name: 'Billing', assigneeId: 'dev' },
      as(lead),
    );

    await call(router.tasks.update, { id: task.id, assigneeId: 'qa' }, as(lead));

    expect(await call(router.tasks.subscribers, { id: task.id }, as(lead))).toEqual({
      memberIds: ['dev', 'lead', 'qa'],
    });
  });

  it('tells subscribers of status and priority, but not the member who changed it', async () => {
    const { orgId, lead, team, started } = await setup();

    const task = await call(
      router.tasks.create,
      { teamId: team.id, name: 'Billing', assigneeId: 'dev' },
      as(lead),
    );

    const watcher = memberOf(orgId, 'watcher', [PERMISSIONS.taskView]);

    await call(router.tasks.subscribe, { id: task.id }, as(watcher));
    await call(router.tasks.update, { id: task.id, statusId: started.id }, as(lead));
    await call(router.tasks.update, { id: task.id, priority: 1 }, as(lead));

    const [moved] = await eventsOf(orgId, EVENTS.taskStatusChanged);

    const priority = (await eventsOf(orgId, EVENTS.taskChanged)).find(
      (event) => event.payload.field === 'priority',
    );

    expect(moved?.notify?.userIds).toEqual(['dev', 'watcher']);
    expect(priority?.notify).toMatchObject({
      userIds: ['dev', 'watcher'],
      title: 'Billing is now urgent',
    });
  });

  it('lets a member stop following, and changes after that skip them', async () => {
    const { orgId, lead, team, started } = await setup();
    const task = await call(router.tasks.create, { teamId: team.id, name: 'Billing' }, as(lead));
    const dev = memberOf(orgId, 'dev');

    await call(router.tasks.subscribe, { id: task.id }, as(dev));
    expect(await call(router.tasks.unsubscribe, { id: task.id }, as(dev))).toEqual({
      memberIds: ['lead'],
    });

    await call(router.tasks.update, { id: task.id, statusId: started.id }, as(dev));

    const [moved] = await eventsOf(orgId, EVENTS.taskStatusChanged);

    expect(moved?.notify?.userIds).toEqual(['lead']);
  });

  it("refuses another organisation's task and members who can't see tasks", async () => {
    const { orgId, lead, team } = await setup();
    const task = await call(router.tasks.create, { teamId: team.id, name: 'Billing' }, as(lead));

    await expect(
      call(router.tasks.subscribe, { id: task.id }, as(memberOf(newOrg()))),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(
      call(router.tasks.subscribe, { id: task.id }, as(memberOf(orgId, 'none', []))),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});
