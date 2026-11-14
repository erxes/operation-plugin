import { useState } from 'react';
import type { z } from 'zod';

// Per-viewer conveniences (a list's view, its folded groups) kept in this
// browser. Storage can be missing or throw (private windows, blocked site
// data); the page then works with the default.

const read = <S extends z.ZodType>(key: string, schema: S, fallback: z.output<S>) => {
  try {
    const raw = window.localStorage.getItem(key);
    const parsed = raw === null ? undefined : schema.safeParse(JSON.parse(raw));

    return parsed?.success ? parsed.data : fallback;
  } catch {
    return fallback;
  }
};

const write = (key: string, value: unknown) => {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Not remembered this time; the page keeps the value until it closes.
  }
};

/** Like `useState`, remembered under `key` in this browser. */
export const useStored = <S extends z.ZodType>(key: string, schema: S, fallback: z.output<S>) => {
  const [value, setValue] = useState(() => read(key, schema, fallback));

  const set = (next: z.output<S>) => {
    setValue(next);
    write(key, next);
  };

  return [value, set] as const;
};
