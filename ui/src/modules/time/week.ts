import { toIsoDay } from 'erxes-ui';

// Weeks as the timesheet shows them: Monday to Sunday, days as `YYYY-MM-DD`.

const DAY_MS = 86_400_000;

/** The day `count` days after `day` (before, when negative). */
export const addDays = (day: string, count: number) => {
  const date = new Date(`${day}T12:00:00`);

  return toIsoDay(new Date(date.getTime() + count * DAY_MS));
};

/** The Monday of the week `day` falls in. */
export const mondayOf = (day: string) => {
  const weekday = new Date(`${day}T12:00:00`).getDay();

  return addDays(day, -((weekday + 6) % 7));
};

/** The seven days from `monday`. */
export const weekOf = (monday: string) =>
  Array.from({ length: 7 }, (_, index) => addDays(monday, index));
