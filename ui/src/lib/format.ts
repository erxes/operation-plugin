/** `ENG-12`: the team's key (the API's `team.key`) and the task's number. */
export const taskRef = (teamKey: string | undefined, number: number) =>
  `${teamKey ?? 'T'}-${number}`;

export const percent = (part: number, whole: number) =>
  whole > 0 ? Math.round((part / whole) * 100) : 0;

/** Blank text is no description: the API stores null. */
export const textOrNull = (value: string) => (value.trim() ? value : null);
