// The days a repeating task falls on. Days are `YYYY-MM-DD`, counted as calendar days with no
// time zone: the organisation's day decides which one is today.

const DAY = 86_400_000;

export type Repeat = {
  frequency: 'daily' | 'weekly' | 'monthly';
  interval: number;
  /** Weekly: 0 Monday to 6 Sunday. */
  weekdays: number[];
  startOn: string;
};

const dateOf = (day: string) => new Date(`${day}T00:00:00Z`);

const dayOf = (date: Date) => date.toISOString().slice(0, 10);

export const addDays = (day: string, count: number) =>
  dayOf(new Date(dateOf(day).getTime() + count * DAY));

const daysBetween = (from: string, to: string) =>
  Math.round((dateOf(to).getTime() - dateOf(from).getTime()) / DAY);

/** 0 Monday to 6 Sunday. */
const weekdayOf = (day: string) => (dateOf(day).getUTCDay() + 6) % 7;

const daily = (repeat: Repeat, from: string) =>
  addDays(
    repeat.startOn,
    Math.ceil(daysBetween(repeat.startOn, from) / repeat.interval) * repeat.interval,
  );

/** Weeks count from the start's Monday; every `interval`th week, on its weekdays. */
const weekly = (repeat: Repeat, from: string) => {
  const monday = addDays(repeat.startOn, -weekdayOf(repeat.startOn));
  const weekdays = repeat.weekdays.length ? repeat.weekdays : [weekdayOf(repeat.startOn)];

  for (let offset = 0; offset < 7 * (repeat.interval + 1); offset += 1) {
    const day = addDays(from, offset);
    const week = Math.floor(daysBetween(monday, day) / 7);

    if (week % repeat.interval === 0 && weekdays.includes(weekdayOf(day))) return day;
  }

  throw new Error('A weekly repeat with no day');
};

/** The start's day of the month, or the month's last day when it is shorter. */
const monthly = (repeat: Repeat, from: string) => {
  const start = dateOf(repeat.startOn);
  const wanted = start.getUTCDate();
  const fromDate = dateOf(from);

  let months =
    (fromDate.getUTCFullYear() - start.getUTCFullYear()) * 12 +
    (fromDate.getUTCMonth() - start.getUTCMonth());

  months = Math.ceil(months / repeat.interval) * repeat.interval;

  for (;;) {
    const year = start.getUTCFullYear() + Math.floor((start.getUTCMonth() + months) / 12);
    const month = (start.getUTCMonth() + months) % 12;
    const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const day = dayOf(new Date(Date.UTC(year, month, Math.min(wanted, last))));

    if (day >= from) return day;

    months += repeat.interval;
  }
};

/** The first day on or after `from`, and not before the start, that the task falls on. */
export const nextDay = (repeat: Repeat, from: string) => {
  const day = from < repeat.startOn ? repeat.startOn : from;

  if (repeat.frequency === 'daily') return daily(repeat, day);

  return repeat.frequency === 'weekly' ? weekly(repeat, day) : monthly(repeat, day);
};
