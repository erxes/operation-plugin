import { call } from '@orpc/server';
import { describe, expect, it } from 'vite-plus/test';
import { withOrg } from '#/db/client.ts';
import { STATUS_TYPES } from '#/db/schema.ts';
import { router } from '#/router.ts';
import { as, memberOf, newOrg } from '#/test/helpers.ts';
import { checkCycles } from '../service.ts';

const DAY = 86_400_000;

const setup = async () => {
  const lead = memberOf(newOrg(), 'lead');
  const team = await call(router.teams.create, { name: 'Core', cycleEnabled: true }, as(lead));
  const statuses = await call(router.statuses.list, { teamId: team.id }, as(lead));
  const status = (type: number) => statuses.find((candidate) => candidate.type === type)?.id;

  return { lead, team, status };
};

describe('cycles', () => {
  it('refuses teams without cycles, past starts and overlaps', async () => {
    const { lead, team } = await setup();
    const off = await call(router.teams.create, { name: 'Off' }, as(lead));
    const soon = new Date(Date.now() + DAY);
    const week = { startDate: soon, endDate: new Date(soon.getTime() + 7 * DAY) };

    await expect(
      call(router.cycles.create, { teamId: off.id, ...week }, as(lead)),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(
      call(
        router.cycles.create,
        { teamId: team.id, startDate: new Date(Date.now() - 3 * DAY), endDate: soon },
        as(lead),
      ),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });

    const cycle = await call(router.cycles.create, { teamId: team.id, ...week }, as(lead));

    expect(cycle).toMatchObject({ number: 1, name: 'Cycle 1', isActive: false });
    await expect(
      call(
        router.cycles.create,
        {
          teamId: team.id,
          startDate: new Date(soon.getTime() + 2 * DAY),
          endDate: new Date(soon.getTime() + 9 * DAY),
        },
        as(lead),
      ),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('starts a cycle beginning today at once', async () => {
    const { lead, team } = await setup();
    const cycle = await call(
      router.cycles.create,
      { teamId: team.id, startDate: new Date(), endDate: new Date(Date.now() + 7 * DAY) },
      as(lead),
    );

    expect(cycle.isActive).toBe(true);
  });

  it('ends with statistics frozen, and moves open tasks into a new cycle as long', async () => {
    const { lead, team, status } = await setup();
    const start = new Date();
    const cycle = await call(
      router.cycles.create,
      { teamId: team.id, startDate: start, endDate: new Date(start.getTime() + 7 * DAY) },
      as(lead),
    );
    const open = await call(
      router.tasks.create,
      { teamId: team.id, name: 'open', cycleId: cycle.id },
      as(lead),
    );

    await call(
      router.tasks.create,
      {
        teamId: team.id,
        name: 'done',
        cycleId: cycle.id,
        statusId: status(STATUS_TYPES.completed),
      },
      as(lead),
    );

    const { ended, next, unfinishedTaskIds } = await call(
      router.cycles.end,
      { id: cycle.id },
      as(lead),
    );

    expect(ended).toMatchObject({ isCompleted: true, isActive: false });
    expect(ended.statistics?.progress).toEqual({
      totalScope: 2,
      totalStartedScope: 0,
      totalCompletedScope: 1,
    });
    expect(next).toMatchObject({ number: 2, isActive: true });
    expect(next.endDate.getTime() - next.startDate.getTime()).toBe(
      cycle.endDate.getTime() - cycle.startDate.getTime(),
    );
    expect(unfinishedTaskIds).toEqual([open.id]);
    expect((await call(router.tasks.get, { id: open.id }, as(lead))).cycleId).toBe(next.id);

    // Ended cycles answer with what they froze, and can't take tasks.
    expect(await call(router.cycles.progress, { id: cycle.id }, as(lead))).toEqual(
      ended.statistics,
    );
    await expect(
      call(router.tasks.create, { teamId: team.id, name: 'late', cycleId: cycle.id }, as(lead)),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('the daily check ends a cycle after its last day and starts the next on its first', async () => {
    const { lead, team } = await setup();
    const now = Date.now();
    const first = await call(
      router.cycles.create,
      { teamId: team.id, startDate: new Date(now), endDate: new Date(now + 2 * DAY) },
      as(lead),
    );
    const second = await call(
      router.cycles.create,
      { teamId: team.id, startDate: new Date(now + 3 * DAY), endDate: new Date(now + 9 * DAY) },
      as(lead),
    );

    expect(
      await withOrg(lead.orgId, (tx) => checkCycles(tx, lead.orgId, new Date(now + DAY))),
    ).toEqual({ ended: 0, started: 0 });
    expect(
      await withOrg(lead.orgId, (tx) =>
        checkCycles(tx, lead.orgId, new Date(now + 3 * DAY + 3_600_000)),
      ),
    ).toEqual({
      ended: 1,
      started: 0,
    });
    expect(await call(router.cycles.get, { id: first.id }, as(lead))).toMatchObject({
      isCompleted: true,
    });
    // Ending activated the next open cycle already.
    expect(await call(router.cycles.get, { id: second.id }, as(lead))).toMatchObject({
      isActive: true,
    });
  });
});
