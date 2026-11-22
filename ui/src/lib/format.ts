import { toIsoDay } from 'erxes-ui';

/** `ENG-12`: the team's key (the API's `team.key`) and the task's number. */
export const taskRef = (teamKey: string | undefined, number: number) =>
  `${teamKey ?? 'T'}-${number}`;

export const percent = (part: number, whole: number) =>
  whole > 0 ? Math.round((part / whole) * 100) : 0;

/** Blank text is no description: the API stores null. */
export const textOrNull = (value: string) => (value.trim() ? value : null);

/** A date as the local day erxes-ui's `DateField` shows, `yyyy-MM-dd`. */
export const isoDayOf = (value: Date | string | null) =>
  value === null ? null : toIsoDay(new Date(value));

/** A day `DateField` saved, as that local day's midnight: what its calendar picked. */
export const fromIsoDay = (day: string | null) => (day ? new Date(`${day}T00:00:00`) : null);
