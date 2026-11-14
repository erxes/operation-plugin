import { PERMISSIONS } from '#/core.ts';
import { and, asc, desc, eq, getTableColumns, inArray, sql, type SQLWrapper } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import type { Tx } from '#/db/client.ts';
import { ActivityValues } from '#/db/columns.ts';
import { activities, notes } from '#/db/schema.ts';
import { inOrder } from '#/lib/sequence.ts';
import { reads } from '#/orpc.ts';
import { decodeCursor, Id, Page, PageInput, pageOf } from '#/modules/shared.ts';

type NewActivity = {
  orgId: string;
  contentId: string;
  module: string;
  action: string;
  newValue?: string | null;
  previousValue?: string | null;
  createdBy: string;
};

const rowOf = (activity: NewActivity) => ({
  orgId: activity.orgId,
  contentId: activity.contentId,
  module: activity.module,
  action: activity.action,
  metadata: {
    newValue: activity.newValue ?? null,
    previousValue: activity.previousValue ?? null,
  },
  createdBy: activity.createdBy,
});

export const recordActivity = (tx: Tx, activity: NewActivity) =>
  tx.insert(activities).values(rowOf(activity));

/** Several entries in one insert; none is a no-op. */
export const recordActivities = async (tx: Tx, entries: NewActivity[]) => {
  if (entries.length > 0) await tx.insert(activities).values(entries.map(rowOf));
};

/**
 * Deletes the notes and history of removed records. They key on `contentId`
 * without a foreign key, because a content id names a task, project or
 * triage request, so nothing cascades to them.
 */
export const removeTrail = async (tx: Tx, contentIds: string[] | SQLWrapper) => {
  const of = (column: typeof notes.contentId | typeof activities.contentId) =>
    Array.isArray(contentIds) ? inArray(column, contentIds) : inArray(column, contentIds);

  await tx.delete(notes).where(of(notes.contentId));
  await tx.delete(activities).where(of(activities.contentId));
};

/** Field → what the history calls it. */
const MODULES: Record<string, string> = {
  name: 'NAME',
  statusId: 'STATUS',
  status: 'STATUS',
  assigneeId: 'ASSIGNEE',
  priority: 'PRIORITY',
  teamId: 'TEAM',
  startDate: 'START_DATE',
  targetDate: 'END_DATE',
  estimatePoint: 'ESTIMATE_POINT',
  projectId: 'PROJECT',
  leadId: 'LEAD',
  cycleId: 'CYCLE',
};

const OPTIONAL = new Set(['startDate', 'targetDate', 'estimatePoint']);

const MERGE_WINDOW_MS = 30 * 60 * 1000;

const asText = (value: unknown) => {
  if (value === null || value === undefined) return null;

  if (value instanceof Date) return value.toISOString();

  if (typeof value === 'string') return value;

  if (typeof value === 'number' || typeof value === 'boolean') return String(value);

  return JSON.stringify(value) ?? null;
};

/**
 * One entry per change. A change of the same field right after the last
 * entry (30 minutes) updates that entry instead, and a change back to where
 * it started removes it, so fiddling with a field leaves one line.
 */
const logChange = async (tx: Tx, activity: NewActivity) => {
  const [last] = await tx
    .select()
    .from(activities)
    .where(eq(activities.contentId, activity.contentId))
    .orderBy(desc(activities.createdAt), desc(activities.id))
    .limit(1);

  if (last && last.module === activity.module && last.action === activity.action) {
    const recent = Date.now() - last.createdAt.getTime() < MERGE_WINDOW_MS;
    const previousValue = last.metadata.previousValue ?? null;

    if (recent && activity.newValue === previousValue) {
      await tx.delete(activities).where(eq(activities.id, last.id));

      return;
    }

    if (recent) {
      await tx
        .update(activities)
        .set({
          metadata: { newValue: activity.newValue ?? null, previousValue },
          createdBy: activity.createdBy,
        })
        .where(eq(activities.id, last.id));

      return;
    }
  }

  await recordActivity(tx, activity);
};

/** One history entry per field the history tracks that `changes` changes. */
export const changeEntries = <T extends Record<string, unknown>>(
  context: { orgId: string; contentId: string; userId: string },
  before: T,
  changes: Partial<T>,
): NewActivity[] =>
  Object.entries(changes).flatMap(([field, next]) => {
    const module = MODULES[field];
    const previousValue = asText(before[field]);
    const newValue = asText(next);

    if (next === undefined || !module || previousValue === newValue) return [];

    let action = 'CHANGED';

    if (OPTIONAL.has(field))
      action = previousValue === null ? 'CREATED' : newValue === null ? 'REMOVED' : 'CHANGED';

    return [{ ...context, createdBy: context.userId, module, action, newValue, previousValue }];
  });

/**
 * Logs what changed between `before` and `changes` for the fields the history
 * tracks. One field at a time: each merge reads the entry the previous one left.
 */
export const recordChanges = async <T extends Record<string, unknown>>(
  tx: Tx,
  context: { orgId: string; contentId: string; userId: string },
  before: T,
  changes: Partial<T>,
) => {
  await inOrder(changeEntries(context, before, changes), (entry) => logChange(tx, entry));
};

/** Teams added to and removed from a project. */
export const recordTeamChanges = (
  tx: Tx,
  context: { orgId: string; contentId: string; userId: string },
  before: string[],
  after: string[],
) => {
  const entry = { ...context, createdBy: context.userId, module: 'TEAM' };

  return recordActivities(tx, [
    ...after
      .filter((id) => !before.includes(id))
      .map((teamId) => ({ ...entry, action: 'CREATED', newValue: teamId })),
    ...before
      .filter((id) => !after.includes(id))
      .map((teamId) => ({ ...entry, action: 'REMOVED', previousValue: teamId })),
  ]);
};

const { orgId, ...columns } = getTableColumns(activities);

const Activity = createSelectSchema(activities, { metadata: ActivityValues }).omit({ orgId: true });

/** Oldest first, as the history reads top to bottom. */
const list = reads(PERMISSIONS.taskView)
  .input(PageInput.extend({ contentId: Id }))
  .output(Page(Activity))
  .handler(async ({ input, context: { tx } }) => {
    const after = decodeCursor(input.cursor);

    const rows = await tx
      .select(columns)
      .from(activities)
      .where(
        and(
          eq(activities.contentId, input.contentId),
          after
            ? sql`(${activities.createdAt}, ${activities.id}) > (${after[0]}::timestamptz, ${after[1]})`
            : undefined,
        ),
      )
      .orderBy(asc(activities.createdAt), asc(activities.id))
      .limit(input.limit + 1);

    return pageOf(rows, input.limit, (row) => [row.createdAt.toISOString(), row.id]);
  });

export const activityProcedures = { list };
