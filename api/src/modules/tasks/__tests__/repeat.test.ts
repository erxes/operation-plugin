import { call } from '@orpc/server';
import { describe, expect, it } from 'vite-plus/test';
import { STATUS_TYPES } from '#/db/schema.ts';
import { router } from '#/router.ts';
import { as, memberOf, newOrg } from '#/test/helpers.ts';
import { nextDay } from '../repeatDays.ts';
import { makeRepeats } from '../repeat.ts';

const every = (frequency: 'daily' | 'weekly' | 'monthly', interval = 1, weekdays: number[] = []) =>
  ({ frequency, interval, weekdays, startOn: '2026-01-31' }) as const;

describe('repeat days', () => {
  it('counts daily, weekly and monthly repeats from their start', () => {
    expect(nextDay(every('daily', 3), '2026-02-01')).toBe('2026-02-03');
    expect(nextDay(every('daily'), '2026-01-01')).toBe('2026-01-31');
    // 2026-01-31 is a Saturday; Monday and Thursday, every other week from its week.
    expect(nextDay(every('weekly', 1, [0, 3]), '2026-02-01')).toBe('2026-02-02');
    expect(nextDay(every('weekly', 2, [0, 3]), '2026-02-01')).toBe('2026-02-09');
    expect(nextDay(every('weekly'), '2026-02-01')).toBe('2026-02-07');
    // The 31st, or the month's last day.
    expect(nextDay(every('monthly'), '2026-02-01')).toBe('2026-02-28');
    expect(nextDay(every('monthly'), '2026-03-01')).toBe('2026-03-31');
    expect(nextDay(every('monthly', 3), '2026-02-01')).toBe('2026-04-30');
  });
});

const setup = async () => {
  const lead = memberOf(newOrg(), 'lead');
  const team = await call(router.teams.create, { name: 'Ops' }, as(lead));
  const statuses = await call(router.statuses.list, { teamId: team.id }, as(lead));
  const started = statuses.find((status) => status.type === STATUS_TYPES.started);

  if (!started) throw new Error('no started status');

  const task = await call(
    router.tasks.create,
    {
      teamId: team.id,
      name: 'Weekly backup check',
      assigneeId: 'dev',
      priority: 2,
      timeEstimate: 5400,
      statusId: started.id,
    },
    as(lead),
  );

  return { lead, team, task };
};

describe('repeating tasks', () => {
  it('makes one copy on its day, in the first to-do status, due after the days given', async () => {
    const { lead, team, task } = await setup();

    const recurrence = await call(
      router.tasks.repeat,
      {
        id: task.id,
        frequency: 'daily',
        interval: 1,
        weekdays: [],
        startOn: '2026-01-05',
        dueAfterDays: 2,
      },
      as(lead),
    );

    // The task itself is today's: the first copy comes tomorrow at the earliest.
    expect(recurrence.nextOn > '2026-01-05').toBe(true);

    const day = new Date(`${recurrence.nextOn}T12:00:00Z`);

    expect(await makeRepeats(lead.orgId, new Date(day.getTime() - 86_400_000))).toBe(0);
    expect(await makeRepeats(lead.orgId, day)).toBe(1);
    // Run again the same day: nothing more.
    expect(await makeRepeats(lead.orgId, day)).toBe(0);

    const { items } = await call(router.tasks.list, { teamId: team.id }, as(lead));
    const copy = items.find((item) => item.id !== task.id);

    expect(items).toHaveLength(2);
    expect(copy).toMatchObject({
      name: 'Weekly backup check',
      assigneeId: 'dev',
      priority: 2,
      timeEstimate: 5400,
      statusType: STATUS_TYPES.unstarted,
    });
    expect(copy?.targetDate?.toISOString().slice(0, 10)).toBe(
      new Date(day.getTime() + 2 * 86_400_000).toISOString().slice(0, 10),
    );

    expect(await call(router.tasks.recurrence, { id: task.id }, as(lead))).toMatchObject({
      lastTaskId: copy?.id,
    });
  });

  it('stops repeating, and refuses sub-tasks', async () => {
    const { lead, team, task } = await setup();

    const sub = await call(
      router.tasks.create,
      { teamId: team.id, name: 'Restore test', parentId: task.id },
      as(lead),
    );

    const weekly = {
      frequency: 'weekly' as const,
      interval: 1,
      weekdays: [0],
      startOn: '2026-01-05',
      dueAfterDays: null,
    };

    await expect(
      call(router.tasks.repeat, { id: sub.id, ...weekly }, as(lead)),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });

    // The task stands for its start day, so a later start's first copy is the week after.
    const later = await call(
      router.tasks.repeat,
      { id: task.id, ...weekly, startOn: '2030-03-04' },
      as(lead),
    );

    expect(later.nextOn).toBe('2030-03-11');

    await call(router.tasks.repeat, { id: task.id, ...weekly }, as(lead));
    await call(router.tasks.stopRepeating, { id: task.id }, as(lead));

    expect(await call(router.tasks.recurrence, { id: task.id }, as(lead))).toBeNull();
    expect(await makeRepeats(lead.orgId, new Date('2027-06-01T12:00:00Z'))).toBe(0);
  });
});
