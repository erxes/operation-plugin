/**
 * The timeline's calendar: which days a scale shows, how wide a day is, and where a task's bar
 * falls. Days are local midnights, as erxes-ui's date pickers save them.
 */

export const SCALES = ['days', 'weeks', 'months'] as const;

export type Scale = (typeof SCALES)[number];

/** Pixels per day, and how far Previous and Next move. */
const SCALE_SPEC = {
  days: { dayWidth: 36, step: 'week' },
  weeks: { dayWidth: 12, step: 'month' },
  months: { dayWidth: 3, step: 'quarter' },
} as const satisfies Record<Scale, { dayWidth: number; step: string }>;

export const dayWidthOf = (scale: Scale) => SCALE_SPEC[scale].dayWidth;

export const startOfDay = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate());

export const addDays = (date: Date, days: number) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

const addMonths = (date: Date, months: number) =>
  new Date(date.getFullYear(), date.getMonth() + months, 1);

/** Whole days from `from` to `to`; a daylight saving change doesn't shift it. */
export const daysBetween = (from: Date, to: Date) =>
  Math.round((startOfDay(to).getTime() - startOfDay(from).getTime()) / 86_400_000);

/** Monday of the date's week. */
const startOfWeek = (date: Date) => addDays(date, -((date.getDay() + 6) % 7));

/** The days a scale shows around `focus`: from its first day, `days` long. */
export type TimelineWindow = { scale: Scale; from: Date; days: number };

export const windowOf = (scale: Scale, focus: Date): TimelineWindow => {
  if (scale === 'days') {
    const from = addDays(startOfWeek(focus), -7);

    return { scale, from, days: 6 * 7 };
  }

  if (scale === 'weeks') {
    const from = addMonths(focus, -1);

    return { scale, from, days: daysBetween(from, addMonths(from, 4)) };
  }

  const from = addMonths(focus, -2);

  return { scale, from, days: daysBetween(from, addMonths(from, 12)) };
};

/** The focus a week, a month or a quarter on, or back. */
export const stepFocus = (scale: Scale, focus: Date, direction: 1 | -1) => {
  const step = SCALE_SPEC[scale].step;

  if (step === 'week') return addDays(focus, 7 * direction);

  return new Date(
    focus.getFullYear(),
    focus.getMonth() + (step === 'month' ? 1 : 3) * direction,
    1,
  );
};

/** Whether a day, counted from the window's first, falls inside it. */
export const dayInside = (window: TimelineWindow, days: number | null): days is number =>
  days !== null && days >= 0 && days < window.days;

export const windowEnd = (window: TimelineWindow) => addDays(window.from, window.days);

/** One header cell: a day, a week or a month, `days` wide, starting `offset` days in. */
export type Tick = { key: string; date: Date; offset: number; days: number };

/** The bands across the header: months on top, then days, weeks or months below. */
export const ticksOf = (window: TimelineWindow) => {
  const end = windowEnd(window);

  const span = (date: Date, next: Date): Tick => {
    const start = date < window.from ? window.from : date;
    const stop = next > end ? end : next;

    return {
      key: date.toISOString(),
      date: start,
      offset: daysBetween(window.from, start),
      days: daysBetween(start, stop),
    };
  };

  const months: Tick[] = [];

  for (let month = addMonths(window.from, 0); month < end; month = addMonths(month, 1)) {
    months.push(span(month, addMonths(month, 1)));
  }

  if (window.scale === 'months') return { top: yearsOf(months), bottom: months };

  const step = window.scale === 'days' ? 1 : 7;
  const first = window.scale === 'days' ? window.from : startOfWeek(window.from);
  const bottom: Tick[] = [];

  for (let day = first; day < end; day = addDays(day, step)) {
    bottom.push(span(day, addDays(day, step)));
  }

  return { top: months, bottom };
};

/** Months merged into the years they fall in. */
const yearsOf = (months: Tick[]) => {
  const years: Tick[] = [];

  for (const month of months) {
    const last = years.at(-1);

    if (last && last.date.getFullYear() === month.date.getFullYear()) {
      years[years.length - 1] = { ...last, days: last.days + month.days };
    } else {
      years.push({ ...month, key: `year-${month.date.getFullYear()}` });
    }
  }

  return years;
};

/** A task's dates as a span of days; a task with one date is one day long on it. */
export type Span = { start: Date; end: Date };

export const spanOf = (task: { startDate: Date | null; targetDate: Date | null }): Span | null => {
  const start = task.startDate ?? task.targetDate;
  const end = task.targetDate ?? task.startDate;

  if (start === null || end === null) return null;

  return { start: startOfDay(start), end: startOfDay(end) };
};

/**
 * Where a span sits in the window, in days, and whether it runs past either edge. A `pinned` span
 * (one being dragged) that leaves the window stays as a day at the edge it left by, so the drag
 * keeps its bar.
 */
export const placeOf = (span: Span, window: TimelineWindow, pinned = false) => {
  const lastDay = window.days - 1;
  const first = daysBetween(window.from, span.start);
  const last = daysBetween(window.from, span.end);
  const left = pinned ? Math.min(Math.max(first, 0), lastDay) : Math.max(first, 0);
  const right = pinned ? Math.max(Math.min(last, lastDay), 0) : Math.min(last, lastDay);

  return {
    left,
    days: right - left + 1,
    cutStart: first < 0,
    cutEnd: last > lastDay,
    visible: right >= left,
  };
};
