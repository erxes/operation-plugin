import { call } from '@orpc/server';
import { describe, expect, it } from 'vite-plus/test';
import { router } from '#/router.ts';
import { as, memberOf, newOrg } from '#/test/helpers.ts';

const setup = async () => {
  const lead = memberOf(newOrg(), 'lead');
  const team = await call(router.teams.create, { name: 'Ops' }, as(lead));
  const task = await call(router.tasks.create, { teamId: team.id, name: 'Audit' }, as(lead));

  return { lead, team, task };
};

describe('activities', () => {
  it('records each tracked change, oldest first', async () => {
    const { lead, task } = await setup();

    await call(router.tasks.update, { id: task.id, priority: 2 }, as(lead));
    await call(router.tasks.update, { id: task.id, estimatePoint: 3 }, as(lead));

    const { items } = await call(router.activities.list, { contentId: task.id }, as(lead));

    expect(items.map((item) => [item.module, item.action])).toEqual([
      ['PRIORITY', 'CHANGED'],
      ['ESTIMATE_POINT', 'CREATED'],
    ]);
    expect(items[0]).toMatchObject({
      createdBy: lead.userId,
      metadata: { previousValue: '0', newValue: '2' },
    });
  });

  it('merges quick changes of one field, and drops a change undone', async () => {
    const { lead, task } = await setup();

    await call(router.tasks.update, { id: task.id, priority: 1 }, as(lead));
    await call(router.tasks.update, { id: task.id, priority: 3 }, as(lead));

    expect(
      (await call(router.activities.list, { contentId: task.id }, as(lead))).items,
    ).toMatchObject([{ module: 'PRIORITY', metadata: { previousValue: '0', newValue: '3' } }]);

    await call(router.tasks.update, { id: task.id, priority: 0 }, as(lead));

    expect((await call(router.activities.list, { contentId: task.id }, as(lead))).items).toEqual(
      [],
    );
  });

  it('pages with a cursor and hides other organisations’ history', async () => {
    const { lead, task } = await setup();

    await call(router.tasks.update, { id: task.id, name: 'Audit 2' }, as(lead));
    await call(router.tasks.update, { id: task.id, priority: 4 }, as(lead));

    const first = await call(router.activities.list, { contentId: task.id, limit: 1 }, as(lead));

    const second = await call(
      router.activities.list,
      { contentId: task.id, limit: 1, cursor: first.nextCursor ?? undefined },
      as(lead),
    );

    expect(first.items.map((item) => item.module)).toEqual(['NAME']);
    expect(second.items.map((item) => item.module)).toEqual(['PRIORITY']);
    expect(
      (await call(router.activities.list, { contentId: task.id }, as(memberOf(newOrg())))).items,
    ).toEqual([]);
  });
});
