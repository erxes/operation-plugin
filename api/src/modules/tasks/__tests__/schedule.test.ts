import { call } from '@orpc/server';
import { describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/core.ts';
import { router } from '#/router.ts';
import { as, memberOf, newOrg } from '#/test/helpers.ts';

const day = (iso: string) => new Date(`${iso}T00:00:00Z`);

const MARCH = { from: day('2026-03-01'), to: day('2026-04-01') };

const plan = async () => {
  const lead = memberOf(newOrg(), 'lead');
  const team = await call(router.teams.create, { name: 'Core' }, as(lead));

  const add = (name: string, startDate: string | null, targetDate: string | null) =>
    call(
      router.tasks.create,
      {
        teamId: team.id,
        name,
        startDate: startDate ? day(startDate) : null,
        targetDate: targetDate ? day(targetDate) : null,
      },
      as(lead),
    );

  await add('Spans March', '2026-02-20', '2026-04-10');
  await add('Due in March', null, '2026-03-15');
  await add('Starts in March', '2026-03-31', null);
  await add('Inside', '2026-03-02', '2026-03-05');
  await add('Before', '2026-01-01', '2026-02-28');
  await add('After', '2026-04-01', '2026-04-03');
  await add('Undated', null, null);

  return { lead, team };
};

describe('the tasks timeline', () => {
  it('lists the tasks whose dates overlap the window, earliest first, and counts the undated', async () => {
    const { lead, team } = await plan();

    const march = await call(router.tasks.schedule, { teamId: team.id, ...MARCH }, as(lead));

    expect(march.items.map((task) => task.name)).toEqual([
      'Spans March',
      'Inside',
      'Due in March',
      'Starts in March',
    ]);
    expect(march.capped).toBe(false);
    expect(march.unscheduledCount).toBe(1);
    expect(march.unscheduledCapped).toBe(false);
  });

  it('points an empty window to the nearest tasks before and after it', async () => {
    const { lead, team } = await plan();

    const may = await call(
      router.tasks.schedule,
      { teamId: team.id, from: day('2026-05-01'), to: day('2026-06-01') },
      as(lead),
    );

    const december = await call(
      router.tasks.schedule,
      { teamId: team.id, from: day('2025-12-01'), to: day('2026-01-01') },
      as(lead),
    );

    const march = await call(router.tasks.schedule, { teamId: team.id, ...MARCH }, as(lead));

    expect(may.items).toEqual([]);
    expect(may.previous).toEqual(day('2026-04-10'));
    expect(may.next).toBeNull();
    expect(december.previous).toBeNull();
    expect(december.next).toEqual(day('2026-01-01'));
    expect([march.previous, march.next]).toEqual([null, null]);
  });

  it('applies the page filter and search', async () => {
    const { lead, team } = await plan();

    const found = await call(
      router.tasks.schedule,
      { teamId: team.id, search: 'march', ...MARCH },
      as(lead),
    );

    expect(found.items.map((task) => task.name).toSorted()).toEqual([
      'Due in March',
      'Spans March',
      'Starts in March',
    ]);
    expect(found.unscheduledCount).toBe(0);
  });

  it('refuses a window that ends before it starts or spans more than 400 days', async () => {
    const { lead, team } = await plan();

    await expect(
      call(router.tasks.schedule, { teamId: team.id, from: MARCH.to, to: MARCH.from }, as(lead)),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });

    await expect(
      call(
        router.tasks.schedule,
        { teamId: team.id, from: day('2026-01-01'), to: day('2027-03-01') },
        as(lead),
      ),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('shows another organisation nothing', async () => {
    await plan();
    const stranger = memberOf(newOrg(), 'stranger');

    const seen = await call(router.tasks.schedule, MARCH, as(stranger));

    expect(seen.items).toEqual([]);
    expect(seen.unscheduledCount).toBe(0);
  });

  it('refuses a member who cannot view tasks', async () => {
    const { team } = await plan();

    const blind = memberOf(
      newOrg(),
      'blind',
      Object.values(PERMISSIONS).filter((permission) => permission !== PERMISSIONS.taskView),
    );

    await expect(
      call(router.tasks.schedule, { teamId: team.id, ...MARCH }, as(blind)),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});
