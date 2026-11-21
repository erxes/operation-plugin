import { type SQLWrapper, sql } from 'drizzle-orm';
import { settings } from './schema.ts';

/**
 * The day a timestamp falls on in the organisation's time zone. A date picker saves a day as its
 * local midnight (16:00 UTC the day before in Ulaanbaatar), so a filter by day compares these days,
 * not UTC ones.
 */
export const orgDay = (column: SQLWrapper) =>
  sql`(${column} at time zone coalesce((select ${settings.timezone} from ${settings}), 'UTC'))::date`;
