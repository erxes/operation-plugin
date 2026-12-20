import { call, ORPCError } from '@orpc/server';
import { describe, expect, it } from 'vite-plus/test';
import { STATUS_TYPES } from '#/db/schema.ts';
import { ACTIONS } from '#/modules/automations/manifest.ts';
import { runAction } from '#/modules/automations/actions.ts';
import { router } from '#/router.ts';
import { as, memberOf, newOrg } from '#/test/helpers.ts';

/** The outcomes of calls made at once, sorted: `ok`, or the error's code. */
const settled = async (calls: Promise<unknown>[]) =>
  (await Promise.allSettled(calls))
    .map((result): string => {
      if (result.status === 'fulfilled') return 'ok';

      const reason: unknown = result.reason;

      return reason instanceof ORPCError ? String(reason.code) : String(reason);
    })
    .toSorted();

const setup = async () => {
  const lead = memberOf(newOrg(), 'lead');

  const team = await call(
    router.teams.create,
    { name: 'Support', triageEnabled: true, cycleEnabled: true },
    as(lead),
  );

  return { lead, team };
};

describe('at the same time, and after the fact', () => {
  it('accepts a request once when two accept it together; the other is told it is decided', async () => {
    const { lead, team } = await setup();
    const triage = await call(router.tasks.request, { teamId: team.id, name: 'Crash' }, as(lead));

    expect(
      await settled([
        call(router.tasks.accept, { id: triage.id }, as(lead)),
        call(router.tasks.accept, { id: triage.id }, as(lead)),
      ]),
    ).toEqual(['BAD_REQUEST', 'ok']);
  });

  it('answers an automation step delivered twice at once with its one result', async () => {
    const { lead, team } = await setup();
    const caller = { orgId: lead.orgId, userId: 'automation-owner' };
    const body = { input: { teamId: team.id, name: 'Call back' }, context: {} };

    const [first, second] = await Promise.all([
      runAction(caller, ACTIONS.taskCreate, 'run-7:step-1', body),
      runAction(caller, ACTIONS.taskCreate, 'run-7:step-1', body),
    ]);

    expect(second).toEqual(first);
    expect((await call(router.tasks.list, { teamId: team.id }, as(lead))).items).toHaveLength(1);
  });

  it('counts a task in the current cycle all through the cycle’s last day', async () => {
    const { lead, team } = await setup();
    const today = new Date(new Date().toISOString().slice(0, 10));

    const cycle = await call(
      router.cycles.create,
      { teamId: team.id, startDate: today, endDate: today },
      as(lead),
    );

    expect(cycle.isActive).toBe(true);

    const task = await call(
      router.tasks.create,
      { teamId: team.id, name: 'Today', cycleId: cycle.id },
      as(lead),
    );

    const filter = JSON.stringify({
      match: 'all',
      rules: [{ path: 'subject.cycle', op: 'eq', value: 'current' }],
    });

    expect(
      (await call(router.tasks.list, { teamId: team.id, filter }, as(lead))).items.map(
        (row) => row.id,
      ),
    ).toEqual([task.id]);
  });

  it('dates a task’s completion to when its status became a done one', async () => {
    const { lead, team } = await setup();

    const status = await call(
      router.statuses.create,
      { teamId: team.id, name: 'Waiting', type: STATUS_TYPES.unstarted, color: '#888888' },
      as(lead),
    );

    const task = await call(
      router.tasks.create,
      { teamId: team.id, name: 'Wait', statusId: status.id },
      as(lead),
    );

    await new Promise((resolve) => {
      setTimeout(resolve, 20);
    });
    await call(router.statuses.update, { id: status.id, type: STATUS_TYPES.completed }, as(lead));

    const done = await call(router.tasks.get, { id: task.id }, as(lead));

    expect(done.statusType).toBe(STATUS_TYPES.completed);
    expect(Number(done.statusChangedAt)).toBeGreaterThan(Number(task.statusChangedAt));
  });
});
