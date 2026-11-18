import { call } from '@orpc/server';
import { describe, expect, it } from 'vite-plus/test';
import { STATUS_TYPES } from '#/db/schema.ts';
import { router } from '#/router.ts';
import { as, memberOf, newOrg } from '#/test/helpers.ts';

describe('the tasks list', () => {
  it('counts every matching task in each status, not just the page', async () => {
    const lead = memberOf(newOrg(), 'lead');
    const team = await call(router.teams.create, { name: 'Core' }, as(lead));
    const statuses = await call(router.statuses.list, { teamId: team.id }, as(lead));
    const started = statuses.find((status) => status.type === STATUS_TYPES.started);

    for (const name of ['One', 'Two', 'Three']) {
      await call(router.tasks.create, { teamId: team.id, name }, as(lead));
    }

    await call(
      router.tasks.create,
      { teamId: team.id, name: 'Going', statusId: started?.id },
      as(lead),
    );

    const page = await call(router.tasks.list, { teamId: team.id, limit: 2 }, as(lead));

    expect(page.items).toHaveLength(2);
    expect(
      page.statusCounts
        .map(({ statusType, count }) => [statusType, count])
        .toSorted(([a = 0], [b = 0]) => a - b),
    ).toEqual([
      [STATUS_TYPES.started, 1],
      [STATUS_TYPES.unstarted, 3],
    ]);
  });
});
