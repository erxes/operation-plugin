import { call } from '@orpc/server';
import { describe, expect, it } from 'vite-plus/test';
import { STATUS_TYPES } from '#/db/schema.ts';
import { EVENTS } from '#/events.ts';
import { router } from '#/router.ts';
import { as, eventsOf, memberOf, newOrg } from '#/test/helpers.ts';
import { remindDue } from '../due.ts';

/** A day as a date picker in Ulaanbaatar saves it: that day's local midnight. */
const day = (iso: string) => new Date(`${iso}T00:00:00+08:00`);

describe('due date reminders', () => {
  it("tells assignees the day before a task is due and the day after it was, in the org's morning", async () => {
    const lead = memberOf(newOrg(), 'lead');
    const team = await call(router.teams.create, { name: 'Web' }, as(lead));
    const statuses = await call(router.statuses.list, { teamId: team.id }, as(lead));
    const done = statuses.find((status) => status.type === STATUS_TYPES.completed);

    if (!done) throw new Error('no completed status');

    await call(router.settings.update, { timezone: 'Asia/Ulaanbaatar' }, as(lead));

    const task = (name: string, targetDate: string, extra: Record<string, unknown> = {}) =>
      call(
        router.tasks.create,
        { teamId: team.id, name, assigneeId: 'dev', targetDate: day(targetDate), ...extra },
        as(lead),
      );

    const soon = await task('Ship the menu', '2026-12-16');
    const late = await task('Fix the footer', '2026-12-14');

    await task('Long overdue', '2026-12-12');
    await task('Already shipped', '2026-12-16', { statusId: done.id });
    await task('Nobody on it', '2026-12-16', { assigneeId: null });

    // 04:00 in Ulaanbaatar: too early.
    expect(await remindDue(lead.orgId, new Date('2026-12-14T20:00:00Z'))).toBe(0);
    // 10:00 on the 15th.
    expect(await remindDue(lead.orgId, new Date('2026-12-15T02:00:00Z'))).toBe(2);

    const [dueSoon] = await eventsOf(lead.orgId, EVENTS.taskDueSoon);
    const [overdue] = await eventsOf(lead.orgId, EVENTS.taskOverdue);

    expect(dueSoon?.payload.taskId).toBe(soon.id);
    expect(dueSoon?.notify).toMatchObject({
      userIds: ['dev'],
      title: 'Ship the menu is due tomorrow',
    });
    expect(overdue?.payload.taskId).toBe(late.id);
    expect(overdue?.notify).toMatchObject({ userIds: ['dev'], title: 'Fix the footer is overdue' });
    // Reminders are the assignee's, not the task's history.
    expect(dueSoon?.entity_type).toBeNull();
  });
});
