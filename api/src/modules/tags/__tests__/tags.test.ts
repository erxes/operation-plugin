import { call } from '@orpc/server';
import { describe, expect, it } from 'vite-plus/test';
import { router } from '#/router.ts';
import { as, memberOf, newOrg } from '#/test/helpers.ts';

describe('tags', () => {
  it('keeps names unique regardless of case, and deleting one takes it off tasks', async () => {
    const lead = memberOf(newOrg(), 'lead');
    const bug = await call(router.tags.create, { name: 'Bug' }, as(lead));

    await expect(call(router.tags.create, { name: 'bug' }, as(lead))).rejects.toMatchObject({
      code: 'CONFLICT',
    });

    const team = await call(router.teams.create, { name: 'Ops' }, as(lead));

    const other = await call(router.tags.create, { name: 'other' }, as(lead));

    const task = await call(
      router.tasks.create,
      { teamId: team.id, name: 'x', tagIds: [bug.id, other.id] },
      as(lead),
    );

    await call(router.tags.remove, { id: bug.id }, as(lead));

    expect((await call(router.tasks.get, { id: task.id }, as(lead))).tagIds).toEqual([other.id]);
  });
});
