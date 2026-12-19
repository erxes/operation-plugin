import { call } from '@orpc/server';
import { describe, expect, it } from 'vite-plus/test';
import { STATUS_TYPES } from '#/db/schema.ts';
import { EVENTS } from '#/events.ts';
import { router } from '#/router.ts';
import { as, eventsOf, memberOf, newOrg } from '#/test/helpers.ts';
import { autoArchive } from '../archive.ts';

const DAY = 24 * 60 * 60 * 1000;

const setup = async () => {
  const orgId = newOrg();
  const lead = memberOf(orgId, 'lead');
  const team = await call(router.teams.create, { name: 'Platform' }, as(lead));
  const statuses = await call(router.statuses.list, { teamId: team.id }, as(lead));

  const statusOf = (type: number) => {
    const status = statuses.find((candidate) => candidate.type === type);

    if (!status) throw new Error(`no status of type ${type}`);

    return status;
  };

  const task = (name: string, parentId?: string) =>
    call(router.tasks.create, { teamId: team.id, name, parentId }, as(lead));

  return { orgId, lead, team, statusOf, task };
};

describe('archive', () => {
  it('takes a task and its sub-tasks out of lists and counts until restored', async () => {
    const { orgId, lead, team, task } = await setup();
    const parent = await task('Old epic');
    const child = await task('Old step', parent.id);

    await task('Current');

    const { ids } = await call(router.tasks.archive, { ids: [parent.id] }, as(lead));

    expect(ids.toSorted()).toEqual([parent.id, child.id].toSorted());

    const live = await call(router.tasks.list, { teamId: team.id }, as(lead));
    const archived = await call(router.tasks.list, { teamId: team.id, archived: true }, as(lead));

    expect(live.items.map((item) => item.name)).toEqual(['Current']);
    expect(live.totalCount).toBe(1);
    expect((await call(router.tasks.counts, { teamId: team.id }, as(lead))).totalCount).toBe(1);
    expect(archived.items.map((item) => item.name).toSorted()).toEqual(['Old epic', 'Old step']);
    expect(await eventsOf(orgId, EVENTS.taskArchived)).toHaveLength(2);

    await call(router.tasks.restore, { ids: [parent.id] }, as(lead));

    expect((await call(router.tasks.list, { teamId: team.id }, as(lead))).totalCount).toBe(3);
    expect((await call(router.tasks.get, { id: child.id }, as(lead))).archivedAt).toBeNull();
  });

  it("archives a team's tasks closed longer ago than its setting, once", async () => {
    const { orgId, lead, team, statusOf, task } = await setup();
    const done = await task('Shipped');
    const cancelled = await task('Dropped');
    const open = await task('Still open');

    await call(
      router.tasks.update,
      { id: done.id, statusId: statusOf(STATUS_TYPES.completed).id },
      as(lead),
    );
    await call(
      router.tasks.update,
      { id: cancelled.id, statusId: statusOf(STATUS_TYPES.cancelled).id },
      as(lead),
    );

    // Off by default.
    await autoArchive(orgId, new Date(Date.now() + 400 * DAY));
    expect(await eventsOf(orgId, EVENTS.taskArchived)).toHaveLength(0);

    await call(router.teams.update, { id: team.id, autoArchiveMonths: 1 }, as(lead));

    // Two weeks on is too soon; forty days on is not.
    await autoArchive(orgId, new Date(Date.now() + 14 * DAY));
    expect(await eventsOf(orgId, EVENTS.taskArchived)).toHaveLength(0);

    await autoArchive(orgId, new Date(Date.now() + 40 * DAY));
    await autoArchive(orgId, new Date(Date.now() + 41 * DAY));

    const archived = await call(router.tasks.list, { teamId: team.id, archived: true }, as(lead));

    expect(archived.items.map((item) => item.id).toSorted()).toEqual(
      [done.id, cancelled.id].toSorted(),
    );
    expect((await call(router.tasks.get, { id: open.id }, as(lead))).archivedAt).toBeNull();
    expect(await eventsOf(orgId, EVENTS.taskArchived)).toHaveLength(2);
  });

  it("can't archive another organisation's task", async () => {
    const { lead, task } = await setup();
    const ours = await task('Ours');

    expect(await call(router.tasks.archive, { ids: [ours.id] }, as(memberOf(newOrg())))).toEqual({
      ids: [],
    });
    expect((await call(router.tasks.get, { id: ours.id }, as(lead))).archivedAt).toBeNull();
  });
});
