import { call } from '@orpc/server';
import { describe, expect, it } from 'vite-plus/test';
import { TIMELINES } from '#/core.ts';
import { EVENTS } from '#/events.ts';
import { withOrg } from '#/db/client.ts';
import { STATUS_TYPES } from '#/db/schema.ts';
import { router } from '#/router.ts';
import { as, eventsOf, memberOf, newOrg } from '#/test/helpers.ts';
import { checkOrgCycles } from '../job.ts';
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

    // Without a name a cycle has none; the UI shows its number in the member's language.
    expect(cycle).toMatchObject({ number: 1, name: null, isActive: false });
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

  it('edits an upcoming cycle like a new one: no past start, no overlap', async () => {
    const { lead, team } = await setup();
    const soon = new Date(Date.now() + 2 * DAY);
    const later = new Date(soon.getTime() + 10 * DAY);

    const cycle = await call(
      router.cycles.create,
      { teamId: team.id, startDate: soon, endDate: new Date(soon.getTime() + 7 * DAY) },
      as(lead),
    );

    await call(
      router.cycles.create,
      { teamId: team.id, startDate: later, endDate: new Date(later.getTime() + 7 * DAY) },
      as(lead),
    );

    const renamed = await call(router.cycles.update, { id: cycle.id, name: 'Polish' }, as(lead));

    expect(renamed.name).toBe('Polish');
    await expect(
      call(
        router.cycles.update,
        { id: cycle.id, startDate: new Date(Date.now() - 2 * DAY) },
        as(lead),
      ),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(
      call(
        router.cycles.update,
        { id: cycle.id, endDate: new Date(later.getTime() + DAY) },
        as(lead),
      ),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('lets an active cycle keep its past start while its end moves', async () => {
    const { lead, team } = await setup();
    const today = new Date();

    const cycle = await call(
      router.cycles.create,
      { teamId: team.id, startDate: today, endDate: new Date(today.getTime() + 7 * DAY) },
      as(lead),
    );

    expect(cycle.isActive).toBe(true);

    const moved = await call(
      router.cycles.update,
      {
        id: cycle.id,
        startDate: new Date(today.getTime() - DAY),
        endDate: new Date(today.getTime() + 9 * DAY),
      },
      as(lead),
    );

    expect(moved.endDate.getTime()).toBe(today.getTime() + 9 * DAY);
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

  it('sums each cycle’s scope by status type, leaving cancelled tasks out', async () => {
    const { lead, team, status } = await setup();

    const cycle = await call(
      router.cycles.create,
      { teamId: team.id, startDate: new Date(), endDate: new Date(Date.now() + 7 * DAY) },
      as(lead),
    );

    const add = (name: string, type: number, estimatePoint?: number) =>
      call(
        router.tasks.create,
        { teamId: team.id, name, cycleId: cycle.id, statusId: status(type), estimatePoint },
        as(lead),
      );

    await add('waiting', STATUS_TYPES.backlog);
    await add('doing', STATUS_TYPES.started, 3);
    await add('done', STATUS_TYPES.completed, 2);
    await add('dropped', STATUS_TYPES.cancelled, 5);

    expect(await call(router.cycles.summaries, { teamId: team.id }, as(lead))).toEqual([
      { id: cycle.id, totalScope: 6, startedScope: 3, completedScope: 2 },
    ]);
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

    // The cycle's timeline tells it was created and ended; the moved task's tells the move.
    expect(
      (await eventsOf(lead.orgId))
        .filter((event) => event.entity_id === cycle.id)
        .map((event) => [event.type, event.entity_type, event.summary]),
    ).toEqual([
      [EVENTS.cycleCreated, TIMELINES.cycle, 'Cycle 1 created'],
      [EVENTS.cycleEnded, TIMELINES.cycle, 'Cycle 1 ended; 1 open tasks moved to Cycle 2'],
    ]);
    expect(
      (await eventsOf(lead.orgId, EVENTS.taskChanged)).find((event) => event.entity_id === open.id),
    ).toMatchObject({ summary: 'Moved open to the next cycle', payload: { after: next.id } });

    // Ended cycles answer with what they froze, and can't take tasks.
    expect(await call(router.cycles.progress, { id: cycle.id }, as(lead))).toMatchObject(
      ended.statistics ?? {},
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

    expect(await withOrg(lead.orgId, (tx) => checkCycles(tx, new Date(now + DAY)))).toEqual({
      ended: 0,
      started: 0,
    });
    expect(
      await withOrg(lead.orgId, (tx) => checkCycles(tx, new Date(now + 3 * DAY + 3_600_000))),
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

  it('the check starts only the earliest due cycle of each team without an active one', async () => {
    const { lead, team } = await setup();
    const other = await call(router.teams.create, { name: 'Web', cycleEnabled: true }, as(lead));
    const now = Date.now();

    const cycle = (teamId: string, fromDay: number) =>
      call(
        router.cycles.create,
        {
          teamId,
          startDate: new Date(now + fromDay * DAY),
          endDate: new Date(now + (fromDay + 2) * DAY),
        },
        as(lead),
      );

    const early = await cycle(team.id, 1);
    const late = await cycle(team.id, 4);
    const web = await cycle(other.id, 2);

    expect(await withOrg(lead.orgId, (tx) => checkCycles(tx, new Date(now + 5 * DAY)))).toEqual({
      ended: 0,
      started: 2,
    });

    const [first, second, third] = await Promise.all(
      [early, late, web].map(({ id }) => call(router.cycles.get, { id }, as(lead))),
    );

    expect(first).toMatchObject({ isActive: true });
    expect(second).toMatchObject({ isActive: false });
    expect(third).toMatchObject({ isActive: true });
  });

  it('the job checks the organisation it runs for, under its own row-level security', async () => {
    const now = Date.now();

    const twoDays = (lead: ReturnType<typeof memberOf>, teamId: string) =>
      call(
        router.cycles.create,
        { teamId, startDate: new Date(now), endDate: new Date(now + 2 * DAY) },
        as(lead),
      );

    const one = await setup();
    const two = await setup();
    const left = await setup();

    const cycles = await Promise.all([
      twoDays(one.lead, one.team.id),
      twoDays(two.lead, two.team.id),
      twoDays(left.lead, left.team.id),
    ]);

    // Core runs the job once per organisation; one without Operation's data has nothing to do.
    for (const orgId of ['org-without-the-plugin', one.lead.orgId, two.lead.orgId]) {
      await checkOrgCycles(orgId, new Date(now + 4 * DAY));
    }

    const [first, second, untouched] = await Promise.all(
      [one, two, left].map(({ lead }, index) =>
        call(router.cycles.get, { id: cycles[index]?.id ?? '' }, as(lead)),
      ),
    );

    expect(first).toMatchObject({ isCompleted: true });
    expect(second).toMatchObject({ isCompleted: true });
    expect(untouched).toMatchObject({ isActive: true, isCompleted: false });
  });

  it('the job leaves alone the cycles of a team that switched cycles off', async () => {
    const { lead, team } = await setup();
    const now = Date.now();

    const cycle = await call(
      router.cycles.create,
      { teamId: team.id, startDate: new Date(now), endDate: new Date(now + 2 * DAY) },
      as(lead),
    );

    await call(router.teams.update, { id: team.id, cycleEnabled: false }, as(lead));
    await checkOrgCycles(lead.orgId, new Date(now + 4 * DAY));

    expect(await call(router.cycles.get, { id: cycle.id }, as(lead))).toMatchObject({
      isActive: true,
      isCompleted: false,
    });
    expect((await call(router.cycles.list, { teamId: team.id }, as(lead))).items).toHaveLength(1);
  });
});
