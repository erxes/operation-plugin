import { createParser } from 'nuqs';
import type { z } from 'zod';

/**
 * An address value that must fit `schema`. Anyone can edit a URL, so one that
 * doesn't reads as absent.
 */
export const fits = <T extends string | number>(schema: z.ZodType<T>) =>
  createParser({ parse: (value) => schema.safeParse(value).data ?? null, serialize: String });
