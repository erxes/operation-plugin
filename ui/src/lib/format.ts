/** `ENG-12`: a team's key is the first letters of its name. */
export const teamKey = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word[0])
    .join('')
    .slice(0, 4)
    .toUpperCase() || 'T';

export const taskRef = (teamName: string | undefined, number: number) =>
  `${teamKey(teamName ?? '')}-${number}`;

export const shortDate = (value: Date | string | null | undefined) =>
  value ? new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '';

export const fullDate = (value: Date | string | null | undefined) =>
  value
    ? new Date(value).toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
    : '';

export const dateTime = (value: Date | string) =>
  new Date(value).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

export const percent = (part: number, whole: number) =>
  whole > 0 ? Math.round((part / whole) * 100) : 0;

/** Blank text is no description: the API stores null. */
export const textOrNull = (value: string) => (value.trim() ? value : null);
