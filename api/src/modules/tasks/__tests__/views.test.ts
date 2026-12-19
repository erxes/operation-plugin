import { call } from '@orpc/server';
import { describe, expect, it } from 'vite-plus/test';
import { router } from '#/router.ts';
import { as, memberOf, newOrg } from '#/test/helpers.ts';

/** A team and its lead, with a dev in the same organisation. */
const aTeam = async () => {
  const orgId = newOrg();
  const lead = memberOf(orgId, 'lead');
  const dev = memberOf(orgId, 'dev');
  const team = await call(router.teams.create, { name: 'Core' }, as(lead));

  const add = (name: string, values: { priority?: number; assigneeId?: string } = {}) =>
    call(router.tasks.create, { teamId: team.id, name, ...values }, as(lead));

  return { lead, dev, team, add };
};

const names = (page: { items: { name: string }[] }) => page.items.map((task) => task.name);

describe('task groups', () => {
  it('counts and lists tasks by assignee, with the unassigned under null', async () => {
    const { lead, team, add } = await aTeam();

    await add('Mine', { assigneeId: lead.userId });
    await add('Also mine', { assigneeId: lead.userId });
    await add('Nobody’s');

    const counts = await call(
      router.tasks.counts,
      { teamId: team.id, groupBy: 'assignee' },
      as(lead),
    );

    expect(
      counts.groupCounts
        .toSorted((a, b) => (a.value ?? '').localeCompare(b.value ?? ''))
        .map(({ value, count }) => [value, count]),
    ).toEqual([
      [null, 1],
      [lead.userId, 2],
    ]);

    const unassigned = await call(
      router.tasks.list,
      { teamId: team.id, groupBy: 'assignee', groupValue: null },
      as(lead),
    );

    expect(names(unassigned)).toEqual(['Nobody’s']);
    expect(unassigned.totalCount).toBe(1);
  });

  it('counts sub-groups inside groups and lists one pair of them', async () => {
    const { lead, dev, team, add } = await aTeam();

    await add('Urgent for lead', { priority: 1, assigneeId: lead.userId });
    await add('Urgent for dev', { priority: 1, assigneeId: dev.userId });
    await add('Low for dev', { priority: 4, assigneeId: dev.userId });
    await add('Low for dev too', { priority: 4, assigneeId: dev.userId });

    const counts = await call(
      router.tasks.counts,
      { teamId: team.id, groupBy: 'priority', subGroupBy: 'assignee' },
      as(lead),
    );

    expect(
      counts.groupCounts
        .map(({ value, subValue, count }) => `${value}/${subValue}:${count}`)
        .toSorted(),
    ).toEqual([`1/${dev.userId}:1`, `1/${lead.userId}:1`, `4/${dev.userId}:2`]);

    const lowForDev = await call(
      router.tasks.list,
      {
        teamId: team.id,
        groupBy: 'priority',
        groupValue: '4',
        subGroupBy: 'assignee',
        subGroupValue: dev.userId,
      },
      as(lead),
    );

    expect(names(lowForDev).toSorted()).toEqual(['Low for dev', 'Low for dev too']);
  });

  it('groups by project and cycle, with tasks outside them under null', async () => {
    const { lead, team, add } = await aTeam();

    const project = await call(
      router.projects.create,
      { name: 'Launch', teamIds: [team.id] },
      as(lead),
    );

    const inProject = await add('In the project');

    await call(router.tasks.update, { id: inProject.id, projectId: project.id }, as(lead));
    await add('Loose');

    const byProject = await call(
      router.tasks.counts,
      { teamId: team.id, groupBy: 'project' },
      as(lead),
    );

    expect(byProject.groupCounts.map(({ value, count }) => [value, count])).toEqual(
      expect.arrayContaining([
        [project.id, 1],
        [null, 1],
      ]),
    );

    const byCycle = await call(
      router.tasks.counts,
      { teamId: team.id, groupBy: 'cycle' },
      as(lead),
    );

    expect(byCycle.groupCounts).toEqual([{ value: null, subValue: null, count: 2 }]);
  });
});

describe('task order', () => {
  it('sorts by priority, urgent first and no priority last', async () => {
    const { lead, team, add } = await aTeam();

    await add('None');
    await add('Low', { priority: 4 });
    await add('Urgent', { priority: 1 });
    await add('Medium', { priority: 3 });

    const first = await call(
      router.tasks.list,
      { teamId: team.id, sort: 'priority', limit: 2 },
      as(lead),
    );

    const rest = await call(
      router.tasks.list,
      { teamId: team.id, sort: 'priority', cursor: first.nextCursor ?? '' },
      as(lead),
    );

    expect([...names(first), ...names(rest)]).toEqual(['Urgent', 'Medium', 'Low', 'None']);
  });

  it('puts new tasks on top of the manual order and moves one between two others', async () => {
    const { lead, team, add } = await aTeam();
    const a = await add('A');
    const b = await add('B');
    const c = await add('C');

    const manual = () =>
      call(router.tasks.list, { teamId: team.id, sort: 'manual' }, as(lead)).then(names);

    expect(await manual()).toEqual(['C', 'B', 'A']);

    await call(router.tasks.move, { id: a.id, afterId: c.id, beforeId: b.id }, as(lead));
    expect(await manual()).toEqual(['C', 'A', 'B']);

    await call(router.tasks.move, { id: c.id, afterId: b.id, beforeId: null }, as(lead));
    expect(await manual()).toEqual(['A', 'B', 'C']);

    await call(router.tasks.move, { id: b.id, afterId: null, beforeId: a.id }, as(lead));
    expect(await manual()).toEqual(['B', 'A', 'C']);
  });

  it('keeps moving a task into the same gap until the gap runs out, then makes room', async () => {
    const { lead, team, add } = await aTeam();
    const low = await add('Low');
    const high = await add('High');
    let above = high;

    // Each drop halves the gap under `High`; 60 halvings outrun a double's precision.
    for (let index = 0; index < 60; index += 1) {
      const task = await add(`Drop ${index}`);

      await call(router.tasks.move, { id: task.id, afterId: above.id, beforeId: low.id }, as(lead));
      above = task;
    }

    const order = await call(
      router.tasks.list,
      { teamId: team.id, sort: 'manual', limit: 100 },
      as(lead),
    ).then(names);

    expect(order).toEqual([
      'High',
      ...Array.from({ length: 60 }, (_, index) => `Drop ${index}`),
      'Low',
    ]);
  });

  it('keeps the last-updated time and refuses neighbours out of order', async () => {
    const { lead, team, add } = await aTeam();
    const a = await add('A');
    const b = await add('B');
    const c = await add('C');

    const moved = await call(
      router.tasks.move,
      { id: b.id, afterId: a.id, beforeId: null },
      as(lead),
    );

    expect(moved.updatedAt).toEqual(b.updatedAt);

    // C is above A: a task can't go below A and above C at once.
    await expect(
      call(router.tasks.move, { id: b.id, afterId: a.id, beforeId: c.id }, as(lead)),
    ).rejects.toThrow('must come after');
    await expect(
      call(router.tasks.move, { id: b.id, afterId: a.id, beforeId: a.id }, as(lead)),
    ).rejects.toThrow('must come after');
    await expect(
      call(router.tasks.move, { id: a.id, afterId: a.id, beforeId: null }, as(lead)),
    ).rejects.toThrow('next to itself');
    expect(
      await call(router.tasks.list, { teamId: team.id, sort: 'manual' }, as(lead)).then(names),
    ).toEqual(['C', 'A', 'B']);
  });
});
