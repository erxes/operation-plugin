import { call } from '@orpc/server';
import { describe, expect, it } from 'vite-plus/test';
import { exclusionViolation, withOrg } from '#/db/client.ts';
import { cycles } from '#/db/schema.ts';
import { router } from '#/router.ts';
import { as, memberOf, newOrg } from '#/test/helpers.ts';

const DAY = 86_400_000;

/** Midnight UTC on the given day of January 2030. */
const day = (number: number) => new Date(Date.UTC(2030, 0, number));

describe('cycle overlaps', () => {
  it('keeps a team’s cycles apart in the database, whatever writes them', async () => {
    const lead = memberOf(newOrg(), 'lead');
    const team = await call(router.teams.create, { name: 'Core', cycleEnabled: true }, as(lead));
    const other = await call(router.teams.create, { name: 'Web', cycleEnabled: true }, as(lead));

    const insert = (teamId: string, number: number, first: number, last: number) =>
      withOrg(lead.orgId, (tx) =>
        tx
          .insert(cycles)
          .values({ orgId: lead.orgId, teamId, number, startDate: day(first), endDate: day(last) }),
      );

    await insert(team.id, 1, 1, 14);
    await expect(insert(team.id, 2, 14, 28).catch(exclusionViolation)).resolves.toBe(
      'operation_cycles_no_overlap',
    );
    await insert(team.id, 2, 15, 28);
    await insert(other.id, 1, 1, 14);
  });

  it('says why it refuses a cycle over another one’s days', async () => {
    const lead = memberOf(newOrg(), 'lead');
    const team = await call(router.teams.create, { name: 'Core', cycleEnabled: true }, as(lead));
    const soon = new Date(Date.now() + DAY);
    const week = { startDate: soon, endDate: new Date(soon.getTime() + 7 * DAY) };

    await call(router.cycles.create, { teamId: team.id, ...week }, as(lead));
    await expect(
      call(router.cycles.create, { teamId: team.id, ...week }, as(lead)),
    ).rejects.toMatchObject({
      code: 'BAD_REQUEST',
      message: 'The dates overlap another cycle of the team',
    });
  });
});
