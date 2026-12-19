import { call, ORPCError } from '@orpc/server';
import { describe, expect, it } from 'vite-plus/test';
import { AUDIT } from '#/core.ts';
import { EVENTS } from '#/events.ts';
import { router } from '#/router.ts';
import { as, auditOf, eventsOf, memberOf, newOrg } from '#/test/helpers.ts';
import { checkOrgCycles } from '../job.ts';

const DAY = 86_400_000;

const setup = async () => {
  const lead = memberOf(newOrg(), 'lead');
  const team = await call(router.teams.create, { name: 'Core', cycleEnabled: true }, as(lead));
  const now = Date.now();

  const cycle = (fromDay: number, days: number) =>
    call(
      router.cycles.create,
      {
        teamId: team.id,
        startDate: new Date(now + fromDay * DAY),
        endDate: new Date(now + (fromDay + days) * DAY),
      },
      as(lead),
    );

  const cycles = async () => (await call(router.cycles.list, { teamId: team.id }, as(lead))).items;

  return { lead, team, now, cycle, cycles };
};

/** The outcomes of calls made at once, in order: `ok`, or the error's code. */
const settled = async (calls: Promise<unknown>[]) =>
  (await Promise.allSettled(calls))
    .map((result): string => {
      if (result.status === 'fulfilled') return 'ok';

      const reason: unknown = result.reason;

      return reason instanceof ORPCError ? String(reason.code) : String(reason);
    })
    .toSorted((a, b) => a.localeCompare(b));

describe('cycles changed at once', () => {
  it('ends a cycle once when two members end it together', async () => {
    const { lead, cycle, cycles } = await setup();
    const sprint = await cycle(0, 7);

    const outcomes = await settled([
      call(router.cycles.end, { id: sprint.id }, as(lead)),
      call(router.cycles.end, { id: sprint.id }, as(lead)),
    ]);

    expect(outcomes).toEqual(['BAD_REQUEST', 'ok']);
    expect((await cycles()).map((row) => [row.number, row.isActive, row.isCompleted])).toEqual([
      [2, true, false],
      [1, false, true],
    ]);
    expect(await eventsOf(lead.orgId, EVENTS.cycleEnded)).toHaveLength(1);
    expect(
      (await auditOf(lead.orgId)).filter((row) => row.action === AUDIT.cycleEnded),
    ).toHaveLength(1);
  });

  it('keeps one cycle of a team active when members start two together', async () => {
    const { lead, cycle, cycles } = await setup();
    const first = await cycle(1, 3);
    const second = await cycle(5, 3);

    const outcomes = await settled([
      call(router.cycles.start, { id: first.id }, as(lead)),
      call(router.cycles.start, { id: second.id }, as(lead)),
    ]);

    expect(outcomes).toEqual(['BAD_REQUEST', 'ok']);
    expect((await cycles()).filter((row) => row.isActive)).toHaveLength(1);
  });

  it('refuses a second cycle over the same days when two are created together', async () => {
    const { cycle, cycles } = await setup();

    expect(await settled([cycle(1, 7), cycle(3, 7)])).toEqual(['BAD_REQUEST', 'ok']);
    expect(await cycles()).toHaveLength(1);
  });

  it('the job and a member ending the same cycle end it once', async () => {
    const { lead, now, cycle, cycles } = await setup();
    const sprint = await cycle(0, 2);

    const [job, member] = await Promise.allSettled([
      checkOrgCycles(lead.orgId, new Date(now + 4 * DAY)),
      call(router.cycles.end, { id: sprint.id }, as(lead)),
    ]);

    // The job never fails on it; the member is refused only if the job ended it first.
    expect(job.status).toBe('fulfilled');
    expect(member.status === 'fulfilled' || member.reason).toSatisfy(
      (outcome) =>
        outcome === true || (outcome instanceof ORPCError && outcome.code === 'BAD_REQUEST'),
    );
    expect((await cycles()).map((row) => [row.number, row.isActive, row.isCompleted])).toEqual([
      [2, true, false],
      [1, false, true],
    ]);
  });

  it('two runs of the job at once end a cycle once', async () => {
    const { lead, now, cycle, cycles } = await setup();

    await cycle(0, 2);
    await Promise.all([
      checkOrgCycles(lead.orgId, new Date(now + 4 * DAY)),
      checkOrgCycles(lead.orgId, new Date(now + 4 * DAY)),
    ]);

    expect((await cycles()).map((row) => [row.number, row.isActive, row.isCompleted])).toEqual([
      [2, true, false],
      [1, false, true],
    ]);
    expect(await eventsOf(lead.orgId, EVENTS.cycleEnded)).toHaveLength(1);
  });
});
