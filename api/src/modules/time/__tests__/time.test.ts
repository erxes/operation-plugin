import { call } from '@orpc/server';
import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/core.ts';
import { withOrg } from '#/db/client.ts';
import { EVENTS } from '#/events.ts';
import { router } from '#/router.ts';
import { as, eventsOf, memberOf, newOrg } from '#/test/helpers.ts';

const setup = async () => {
  const orgId = newOrg();
  const lead = memberOf(orgId, 'lead');
  const team = await call(router.teams.create, { name: 'Platform' }, as(lead));
  const task = await call(router.tasks.create, { teamId: team.id, name: 'Billing' }, as(lead));

  return { orgId, lead, team, task };
};

const HOUR = 3600;

/** Moves an entry's start back, as if its timer had run that long. */
const backdate = (orgId: string, id: string, seconds: number) =>
  withOrg(orgId, (tx) =>
    tx.execute(
      sql`update operation_time_entries set started_at = now() - make_interval(secs => ${seconds}) where id = ${id}`,
    ),
  );

describe('time tracking', () => {
  it('keeps a time estimate on the task, tells the change, and refuses one under a minute', async () => {
    const { orgId, lead, task } = await setup();

    const updated = await call(
      router.tasks.update,
      { id: task.id, timeEstimate: 4 * HOUR },
      as(lead),
    );

    expect(updated.timeEstimate).toBe(4 * HOUR);
    expect((await eventsOf(orgId)).map((event) => event.summary)).toContain(
      'Changed the time estimate of Billing',
    );

    await expect(
      call(router.tasks.update, { id: task.id, timeEstimate: 30 }, as(lead)),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });

    const cleared = await call(router.tasks.update, { id: task.id, timeEstimate: null }, as(lead));

    expect(cleared.timeEstimate).toBeNull();
  });

  it('logs time by hand and totals it per member', async () => {
    const { orgId, lead, task } = await setup();
    const dev = memberOf(orgId, 'dev', [PERMISSIONS.taskView, PERMISSIONS.timeLog]);
    const yesterday = new Date(Date.now() - 86_400_000);

    await call(
      router.time.log,
      { taskId: task.id, startedAt: yesterday, seconds: 2 * HOUR, note: 'Schema' },
      as(dev),
    );
    await call(router.time.log, { taskId: task.id, startedAt: yesterday, seconds: 1800 }, as(lead));
    await call(router.time.log, { taskId: task.id, startedAt: yesterday, seconds: 900 }, as(dev));

    const logged = await call(router.time.entries, { taskId: task.id }, as(lead));

    expect(logged.totalSeconds).toBe(2 * HOUR + 2700);
    expect(logged.byMember).toEqual([
      { memberId: 'dev', seconds: 2 * HOUR + 900 },
      { memberId: 'lead', seconds: 1800 },
    ]);

    const events = await eventsOf(orgId, EVENTS.timeLogged);

    expect(events.map((event) => event.summary)).toEqual([
      'Logged 2h on Billing',
      'Logged 30m on Billing',
      'Logged 15m on Billing',
    ]);
    expect(events[0]).toMatchObject({ entity_type: 'operation.task', entity_id: task.id });
  });

  it('runs one timer per member: starting another stops and logs the first', async () => {
    const { orgId, lead, team, task } = await setup();
    const other = await call(router.tasks.create, { teamId: team.id, name: 'Invoices' }, as(lead));

    const first = await call(router.time.start, { taskId: task.id }, as(lead));

    expect(first.stopped).toBeNull();
    expect(first.entry.seconds).toBeNull();

    await backdate(orgId, first.entry.id, 1500);

    const second = await call(router.time.start, { taskId: other.id }, as(lead));

    expect(second.stopped).toMatchObject({ id: first.entry.id, taskId: task.id });
    expect(second.stopped?.seconds).toBeGreaterThanOrEqual(1500);

    expect(await call(router.time.running, undefined, as(lead))).toMatchObject({
      entry: { id: second.entry.id },
      task: { id: other.id, name: 'Invoices', number: 2 },
    });

    await backdate(orgId, second.entry.id, 600);

    const stopped = await call(router.time.stop, undefined, as(lead));

    expect(stopped?.seconds).toBeGreaterThanOrEqual(600);
    expect(await call(router.time.running, undefined, as(lead))).toBeNull();
    expect(await call(router.time.stop, undefined, as(lead))).toBeNull();
  });

  it("lets a member change and delete their own entries, and a lead anyone's", async () => {
    const { orgId, lead, task } = await setup();
    const dev = memberOf(orgId, 'dev', [PERMISSIONS.taskView, PERMISSIONS.timeLog]);
    const qa = memberOf(orgId, 'qa', [PERMISSIONS.taskView, PERMISSIONS.timeLog]);

    const entry = await call(
      router.time.log,
      { taskId: task.id, startedAt: new Date(), seconds: HOUR },
      as(dev),
    );

    expect(
      await call(router.time.update, { id: entry.id, seconds: 5400, note: 'Review' }, as(dev)),
    ).toMatchObject({ seconds: 5400, note: 'Review' });

    await expect(
      call(router.time.update, { id: entry.id, seconds: 60 }, as(qa)),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(call(router.time.remove, { id: entry.id }, as(qa))).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });

    await call(router.time.update, { id: entry.id, note: null }, as(lead));
    await call(router.time.remove, { id: entry.id }, as(lead));

    expect((await call(router.time.entries, { taskId: task.id }, as(dev))).items).toEqual([]);
  });

  it("logs someone else's time only with time.manage", async () => {
    const { orgId, lead, task } = await setup();
    const dev = memberOf(orgId, 'dev', [PERMISSIONS.taskView, PERMISSIONS.timeLog]);
    const startedAt = new Date();

    await expect(
      call(router.time.log, { taskId: task.id, startedAt, seconds: HOUR, memberId: 'qa' }, as(dev)),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });

    expect(
      await call(
        router.time.log,
        { taskId: task.id, startedAt, seconds: HOUR, memberId: 'qa' },
        as(lead),
      ),
    ).toMatchObject({ memberId: 'qa', createdBy: 'lead' });
  });

  it('refuses a running timer a length, time in the future, and archived tasks', async () => {
    const { lead, task } = await setup();
    const { entry } = await call(router.time.start, { taskId: task.id }, as(lead));

    await expect(
      call(router.time.update, { id: entry.id, seconds: HOUR }, as(lead)),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(
      call(
        router.time.log,
        { taskId: task.id, startedAt: new Date(Date.now() + 86_400_000), seconds: HOUR },
        as(lead),
      ),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });

    await call(router.tasks.archive, { ids: [task.id] }, as(lead));

    await expect(call(router.time.start, { taskId: task.id }, as(lead))).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
  });

  it('sums a timesheet per member, task and day, filtered by project', async () => {
    const { orgId, lead, team, task } = await setup();

    const project = await call(
      router.projects.create,
      { name: 'Launch', teamIds: [team.id] },
      as(lead),
    );

    const planned = await call(
      router.tasks.create,
      { teamId: team.id, name: 'Pricing page', projectId: project.id },
      as(lead),
    );

    const dev = memberOf(orgId, 'dev', [PERMISSIONS.taskView, PERMISSIONS.timeLog]);
    const monday = new Date('2026-12-14T03:00:00Z');
    const tuesday = new Date('2026-12-15T03:00:00Z');

    await call(router.time.log, { taskId: task.id, startedAt: monday, seconds: HOUR }, as(dev));
    await call(router.time.log, { taskId: planned.id, startedAt: monday, seconds: HOUR }, as(dev));
    await call(router.time.log, { taskId: planned.id, startedAt: monday, seconds: 1800 }, as(dev));
    await call(router.time.log, { taskId: planned.id, startedAt: tuesday, seconds: 600 }, as(lead));

    const week = await call(router.time.report, { from: '2026-12-14', to: '2026-12-20' }, as(lead));

    expect(week.totalSeconds).toBe(2 * HOUR + 2400);
    expect(week.rows).toHaveLength(3);

    const launch = await call(
      router.time.report,
      { from: '2026-12-14', to: '2026-12-20', projectId: project.id, memberIds: ['dev'] },
      as(lead),
    );

    expect(launch.rows).toEqual([
      { memberId: 'dev', taskId: planned.id, day: '2026-12-14', seconds: 5400 },
    ]);
    expect(launch.tasks).toMatchObject([{ id: planned.id, name: 'Pricing page', number: 2 }]);

    expect(
      (await call(router.time.report, { from: '2026-12-15', to: '2026-12-15' }, as(lead))).rows,
    ).toEqual([{ memberId: 'lead', taskId: planned.id, day: '2026-12-15', seconds: 600 }]);
  });

  it("counts days in the member's time zone when it is given", async () => {
    const { lead, task } = await setup();
    // 20:00 UTC on the 14th is 04:00 on the 15th in Ulaanbaatar.
    const evening = new Date('2026-12-14T20:00:00Z');

    await call(router.time.log, { taskId: task.id, startedAt: evening, seconds: HOUR }, as(lead));

    const days = async (timeZone?: string) =>
      (
        await call(router.time.report, { from: '2026-12-14', to: '2026-12-15', timeZone }, as(lead))
      ).rows.map((row) => row.day);

    expect(await days()).toEqual(['2026-12-14']);
    expect(await days('Asia/Ulaanbaatar')).toEqual(['2026-12-15']);
    await expect(days('Mars/Olympus')).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it("hides another organisation's time and refuses members who can't log it", async () => {
    const { orgId, lead, task } = await setup();

    await call(
      router.time.log,
      { taskId: task.id, startedAt: new Date(), seconds: HOUR },
      as(lead),
    );

    const stranger = memberOf(newOrg());

    expect((await call(router.time.entries, { taskId: task.id }, as(stranger))).items).toEqual([]);
    expect((await call(router.time.report, {}, as(stranger))).rows).toEqual([]);
    await expect(call(router.time.start, { taskId: task.id }, as(stranger))).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });

    const viewer = memberOf(orgId, 'viewer', [PERMISSIONS.taskView]);

    await expect(call(router.time.start, { taskId: task.id }, as(viewer))).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });
});
