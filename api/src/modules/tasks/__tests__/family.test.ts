import { call } from '@orpc/server';
import { describe, expect, it } from 'vite-plus/test';
import { STATUS_TYPES } from '#/db/schema.ts';
import { router } from '#/router.ts';
import { as, memberOf, newOrg } from '#/test/helpers.ts';

const setup = async () => {
  const orgId = newOrg();
  const lead = memberOf(orgId, 'lead');
  const team = await call(router.teams.create, { name: 'Platform' }, as(lead));
  const statuses = await call(router.statuses.list, { teamId: team.id }, as(lead));
  const done = statuses.find((status) => status.type === STATUS_TYPES.completed);

  if (!done) throw new Error('no done status');

  const task = (name: string, parentId?: string) =>
    call(router.tasks.create, { teamId: team.id, name, parentId }, as(lead));

  return { orgId, lead, team, done, task };
};

describe('sub-tasks', () => {
  it("lists a task's sub-tasks and counts the closed ones", async () => {
    const { lead, done, task } = await setup();
    const parent = await task('Launch');
    const first = await task('Docs', parent.id);

    await task('Pricing page', parent.id);
    await call(router.tasks.update, { id: first.id, statusId: done.id }, as(lead));

    const children = await call(router.tasks.list, { parentId: parent.id }, as(lead));

    expect(children.items.map((child) => child.name).toSorted()).toEqual(['Docs', 'Pricing page']);
    expect(await call(router.tasks.summaries, { ids: [parent.id, first.id] }, as(lead))).toEqual([
      { id: parent.id, subTasks: 2, subTasksClosed: 1, blockedBy: 0 },
      { id: first.id, subTasks: 0, subTasksClosed: 0, blockedBy: 0 },
    ]);
  });

  it('refuses a loop, itself as parent and a parent that does not exist', async () => {
    const { lead, task } = await setup();
    const top = await task('Top');
    const middle = await task('Middle', top.id);
    const bottom = await task('Bottom', middle.id);

    await expect(
      call(router.tasks.update, { id: top.id, parentId: bottom.id }, as(lead)),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(
      call(router.tasks.update, { id: top.id, parentId: top.id }, as(lead)),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(task('Orphan', 'no-such-task')).rejects.toMatchObject({ code: 'NOT_FOUND' });

    // Moving a sub-tree elsewhere is fine.
    const moved = await call(router.tasks.update, { id: bottom.id, parentId: top.id }, as(lead));

    expect(moved.parentId).toBe(top.id);
  });

  it('keeps sub-tasks as top-level tasks when their parent is deleted', async () => {
    const { lead, task } = await setup();
    const parent = await task('Old plan');
    const child = await task('Still needed', parent.id);

    await call(router.tasks.remove, { id: parent.id }, as(lead));

    expect((await call(router.tasks.get, { id: child.id }, as(lead))).parentId).toBeNull();
  });

  it("keeps another team's sub-task when the parent's team is deleted", async () => {
    const { lead, task, team } = await setup();
    const other = await call(router.teams.create, { name: 'Design' }, as(lead));
    const parent = await task('Rebrand');

    const child = await call(
      router.tasks.create,
      { teamId: other.id, name: 'New logo', parentId: parent.id },
      as(lead),
    );

    await call(router.teams.remove, { id: team.id }, as(lead));

    expect((await call(router.tasks.get, { id: child.id }, as(lead))).parentId).toBeNull();
  });

  it("can't put a task under another organisation's task", async () => {
    const { task } = await setup();
    const parent = await task('Ours');
    const stranger = memberOf(newOrg());
    const team = await call(router.teams.create, { name: 'Theirs' }, as(stranger));

    await expect(
      call(
        router.tasks.create,
        { teamId: team.id, name: 'Sneaky', parentId: parent.id },
        as(stranger),
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
