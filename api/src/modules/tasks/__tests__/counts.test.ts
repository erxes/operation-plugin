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

    const counts = await call(router.tasks.counts, { teamId: team.id }, as(lead));

    expect(counts.totalCount).toBe(4);
    expect(
      counts.groupCounts
        .map(({ value, count }) => [value, count])
        .toSorted(([, a = 0], [, b = 0]) => Number(a) - Number(b)),
    ).toEqual([
      [started?.id, 1],
      [statuses.find((status) => status.type === STATUS_TYPES.unstarted)?.id, 3],
    ]);
  });

  it('pages one status or one status type on its own, as a board column does', async () => {
    const lead = memberOf(newOrg(), 'lead');
    const team = await call(router.teams.create, { name: 'Core' }, as(lead));
    const statuses = await call(router.statuses.list, { teamId: team.id }, as(lead));
    const backlog = statuses.find((status) => status.type === STATUS_TYPES.backlog);

    for (const name of ['One', 'Two', 'Three']) {
      await call(router.tasks.create, { teamId: team.id, name }, as(lead));
    }

    for (const name of ['Later', 'Someday']) {
      await call(router.tasks.create, { teamId: team.id, name, statusId: backlog?.id }, as(lead));
    }

    const first = await call(
      router.tasks.list,
      {
        teamId: team.id,
        groupBy: 'status',
        groupValue: backlog?.id,
        sort: 'updated',
        limit: 1,
      },
      as(lead),
    );

    expect(first.items).toHaveLength(1);
    expect(first.totalCount).toBe(2);

    const next = await call(
      router.tasks.list,
      {
        teamId: team.id,
        groupBy: 'status',
        groupValue: backlog?.id,
        sort: 'updated',
        cursor: first.nextCursor ?? '',
      },
      as(lead),
    );

    expect([...first.items, ...next.items].map((task) => task.name).toSorted()).toEqual([
      'Later',
      'Someday',
    ]);
    expect(next.nextCursor).toBeNull();

    const todo = await call(
      router.tasks.list,
      { teamId: team.id, groupBy: 'statusType', groupValue: String(STATUS_TYPES.unstarted) },
      as(lead),
    );

    expect(todo.items.map((task) => task.name).toSorted()).toEqual(['One', 'Three', 'Two']);
  });
});
