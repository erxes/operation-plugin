import { call } from '@orpc/server';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vite-plus/test';
import { withOrg } from '#/db/client.ts';
import { STATUS_TYPES, tasks } from '#/db/schema.ts';
import { router } from '#/router.ts';
import { as, memberOf, newOrg } from '#/test/helpers.ts';

/** Moves a task's dates, as if it had been made and closed then. */
const backdate = (orgId: string, id: string, createdAt: string, closedAt?: string) =>
  withOrg(orgId, (tx) =>
    tx
      .update(tasks)
      .set({
        createdAt: new Date(createdAt),
        ...(closedAt ? { statusChangedAt: new Date(closedAt) } : {}),
      })
      .where(eq(tasks.id, id)),
  );

describe('insights', () => {
  it('counts created and closed tasks per week, with scope, lead time and assignees', async () => {
    const lead = memberOf(newOrg(), 'lead');
    const team = await call(router.teams.create, { name: 'Ops' }, as(lead));
    const statuses = await call(router.statuses.list, { teamId: team.id }, as(lead));
    const done = statuses.find((status) => status.type === STATUS_TYPES.completed);
    const cancelled = statuses.find((status) => status.type === STATUS_TYPES.cancelled);

    if (!done || !cancelled) throw new Error('no closed statuses');

    const make = (name: string, fields: Record<string, unknown> = {}) =>
      call(router.tasks.create, { teamId: team.id, name, ...fields }, as(lead));

    // Monday 2026-03-02 and the week after.
    const fast = await make('Fast', { assigneeId: 'ana', statusId: done.id, estimatePoint: 3 });
    const slow = await make('Slow', { assigneeId: 'ana', statusId: done.id });
    const dropped = await make('Dropped', { statusId: cancelled.id });
    const open = await make('Open', { assigneeId: 'bat' });

    await backdate(lead.orgId, fast.id, '2026-03-02T09:00:00Z', '2026-03-04T09:00:00Z');
    await backdate(lead.orgId, slow.id, '2026-03-03T09:00:00Z', '2026-03-11T09:00:00Z');
    await backdate(lead.orgId, dropped.id, '2026-03-03T09:00:00Z', '2026-03-05T09:00:00Z');
    await backdate(lead.orgId, open.id, '2026-03-10T09:00:00Z');

    const result = await call(
      router.tasks.insights,
      { from: '2026-03-02', to: '2026-03-15', teamId: team.id, timeZone: 'UTC' },
      as(lead),
    );

    expect(result.weeks).toEqual([
      {
        week: '2026-03-02',
        created: 3,
        completed: 1,
        cancelled: 1,
        completedScope: 3,
        leadDays: 2,
      },
      {
        week: '2026-03-09',
        created: 1,
        completed: 1,
        cancelled: 0,
        completedScope: 1,
        leadDays: 8,
      },
    ]);

    expect(result.totals).toEqual({
      created: 4,
      completed: 2,
      cancelled: 1,
      completedScope: 4,
      leadDays: 5,
    });

    expect(result.assignees).toEqual([
      { assigneeId: 'ana', completed: 2, completedScope: 4, leadDays: 5, open: 0 },
      { assigneeId: 'bat', completed: 0, completedScope: 0, leadDays: null, open: 1 },
    ]);
  });

  it('refuses a range that ends before it starts', async () => {
    const lead = memberOf(newOrg(), 'lead');

    await expect(
      call(router.tasks.insights, { from: '2026-03-10', to: '2026-03-01' }, as(lead)),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });
});
