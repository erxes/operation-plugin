import { call } from '@orpc/server';
import { describe, expect, it } from 'vite-plus/test';
import { withOrg } from '#/db/client.ts';
import { dayIn } from '#/modules/progress.ts';
import { router } from '#/router.ts';
import { as, memberOf, newOrg } from '#/test/helpers.ts';
import { checkCycles } from '../service.ts';

const HOUR = 3_600_000;

/** A lead of a fresh organisation in `timezone`, with a team that plans in cycles. */
const team = async (timezone: string) => {
  const lead = memberOf(newOrg(), 'lead');

  await call(router.settings.update, { timezone }, as(lead));

  const { id } = await call(router.teams.create, { name: 'Core', cycleEnabled: true }, as(lead));

  return { lead, teamId: id };
};

describe('the cycle after one that ends', () => {
  it('starts the day after its last day and is as many days long', async () => {
    const zone = 'Asia/Ulaanbaatar';
    const { lead, teamId } = await team(zone);

    // 1 to 14 January, at the organisation's midnights.
    const cycle = await call(
      router.cycles.create,
      {
        teamId,
        startDate: new Date('2029-12-31T16:00:00Z'),
        endDate: new Date('2030-01-13T16:00:00Z'),
      },
      as(lead),
    );

    const { next } = await call(router.cycles.end, { id: cycle.id }, as(lead));

    expect([dayIn(next.startDate, zone), dayIn(next.endDate, zone)]).toEqual([
      '2030-01-15',
      '2030-01-28',
    ]);
  });

  it('of a one-day cycle, is the next day, and the daily check makes it once', async () => {
    const { lead, teamId } = await team('UTC');
    const day = new Date('2030-01-01T00:00:00Z');

    await call(router.cycles.create, { teamId, startDate: day, endDate: day }, as(lead));
    await withOrg(lead.orgId, (tx) => checkCycles(tx, new Date('2030-01-01T12:00:00Z')));

    const after = new Date('2030-01-02T01:00:00Z');

    await withOrg(lead.orgId, (tx) => checkCycles(tx, after));
    await withOrg(lead.orgId, (tx) => checkCycles(tx, new Date(after.getTime() + HOUR)));

    const { items } = await call(router.cycles.list, { teamId }, as(lead));

    expect(
      items
        .map((cycle) => [cycle.number, dayIn(cycle.startDate, 'UTC'), dayIn(cycle.endDate, 'UTC')])
        .toSorted(([a = 0], [b = 0]) => Number(a) - Number(b)),
    ).toEqual([
      [1, '2030-01-01', '2030-01-01'],
      [2, '2030-01-02', '2030-01-02'],
    ]);
  });
});
