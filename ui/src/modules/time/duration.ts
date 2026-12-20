// How long, as members type it and read it: "1h 30m", "90m", "1.5h", "1:30" or a bare number of
// minutes, as Jira's and Harvest's time fields take it.

const UNIT = /(\d+(?:[.,]\d+)?)\s*(hours?|hrs|hr|h|ц|minutes?|mins|min|мин|m)/giu;

/** Seconds from what a member typed; null when it reads as no length. */
export const parseDuration = (text: string): number | null => {
  const value = text.trim().toLowerCase();

  if (!value) return null;

  const clock = /^(\d+):([0-5]\d)$/.exec(value);

  if (clock) return Number(clock[1]) * 3600 + Number(clock[2]) * 60 || null;

  if (/^\d+(?:[.,]\d+)?$/.test(value)) {
    return Math.round(Number(value.replace(',', '.'))) * 60 || null;
  }

  let seconds = 0;
  let rest = value;

  for (const [whole, amount = '0', unit = ''] of value.matchAll(UNIT)) {
    const number = Number(amount.replace(',', '.'));

    seconds += /^(h|ц)/.test(unit) ? number * 3600 : number * 60;
    rest = rest.replace(whole, '');
  }

  // Anything left over is a typo, not a length.
  if (rest.trim()) return null;

  return Math.round(seconds / 60) * 60 || null;
};

/** "1h 30m", "45m": a logged length, to the minute; under a minute is "<1m". */
export const formatDuration = (seconds: number) => {
  if (seconds > 0 && seconds < 30) return '<1m';

  const minutes = Math.round(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const left = minutes % 60;

  if (hours === 0) return `${left}m`;

  return left === 0 ? `${hours}h` : `${hours}h ${left}m`;
};

/** "1:05:09": a running timer, to the second. */
export const formatClock = (seconds: number) => {
  const whole = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(whole / 3600);
  const minutes = String(Math.floor((whole % 3600) / 60)).padStart(2, '0');
  const rest = String(whole % 60).padStart(2, '0');

  return `${hours}:${minutes}:${rest}`;
};

/** "6.5": hours for a timesheet's cells and its export. */
export const formatHours = (seconds: number) => {
  const hours = Math.round((seconds / 3600) * 100) / 100;

  return String(hours);
};
