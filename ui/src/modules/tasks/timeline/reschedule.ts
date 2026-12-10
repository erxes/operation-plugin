import { addDays, spanOf } from './timelineScale.ts';

/** What a drag or an arrow key changes: the whole bar, or one of its ends. */
export type Edit = 'move' | 'start' | 'end';

export type Dates = { startDate: Date | null; targetDate: Date | null };

const shift = (date: Date | null, days: number) => (date === null ? null : addDays(date, days));

/**
 * The task's dates after moving its bar or one end `days` days, or null when nothing changes.
 * Moving keeps the dates it has. An end never passes the other; changing an end of a one-date task
 * gives it both dates, keeping the one it had as is.
 */
export const reschedule = (task: Dates, edit: Edit, days: number): Dates | null => {
  const span = spanOf(task);

  if (!span || days === 0) return null;

  if (edit === 'move') {
    return { startDate: shift(task.startDate, days), targetDate: shift(task.targetDate, days) };
  }

  if (edit === 'start') {
    const moved = addDays(span.start, days);
    const start = moved > span.end ? span.end : moved;

    // Pushed against the other end: the bar is unchanged.
    if (start.getTime() === span.start.getTime()) return null;

    return { startDate: start, targetDate: task.targetDate ?? span.end };
  }

  const moved = addDays(span.end, days);
  const end = moved < span.start ? span.start : moved;

  if (end.getTime() === span.end.getTime()) return null;

  return { startDate: task.startDate ?? span.start, targetDate: end };
};
