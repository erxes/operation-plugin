import { and, asc, desc, eq, sql } from 'drizzle-orm';
import type { Tx } from '#/db/client.ts';
import { activities } from '#/db/schema.ts';
import { reads } from '#/orpc.ts';
import { decodeCursor, Id, PageInput, pageOf } from '#/modules/shared.ts';

type Activity = {
  orgId: string;
  contentId: string;
  module: string;
  action: string;
  newValue?: string | null;
  previousValue?: string | null;
  createdBy: string;
};

export const recordActivity = (tx: Tx, activity: Activity) =>
  tx.insert(activities).values({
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
const logChange = async (tx: Tx, activity: Activity) => {
  const [last] = await tx
    .select()
    .from(activities)
    .where(and(eq(activities.orgId, activity.orgId), eq(activities.contentId, activity.contentId)))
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
        .set({ metadata: { newValue: activity.newValue ?? null, previousValue } })
        .where(eq(activities.id, last.id));

      return;
    }
  }

  await recordActivity(tx, activity);
};

/** Logs what changed between `before` and `changes` for the fields the history tracks. */
export const recordChanges = async <T extends Record<string, unknown>>(
  tx: Tx,
  context: { orgId: string; contentId: string; userId: string },
  before: T,
  changes: Partial<T>,
) => {
  for (const [field, next] of Object.entries(changes)) {
    if (next === undefined) continue;

    const module = MODULES[field];
    const previousValue = asText(before[field]);
    const newValue = asText(next);

    if (!module || previousValue === newValue) continue;

    let action = 'CHANGED';

    if (OPTIONAL.has(field))
      action = previousValue === null ? 'CREATED' : newValue === null ? 'REMOVED' : 'CHANGED';

    await logChange(tx, {
      ...context,
      createdBy: context.userId,
      module,
      action,
      newValue,
      previousValue,
    });
  }
};

/** Teams added to and removed from a project. */
export const recordTeamChanges = async (
  tx: Tx,
  context: { orgId: string; contentId: string; userId: string },
  before: string[],
  after: string[],
) => {
  for (const teamId of after.filter((id) => !before.includes(id))) {
    await recordActivity(tx, {
      ...context,
      createdBy: context.userId,
      module: 'TEAM',
      action: 'CREATED',
      newValue: teamId,
    });
  }

  for (const teamId of before.filter((id) => !after.includes(id))) {
    await recordActivity(tx, {
      ...context,
      createdBy: context.userId,
      module: 'TEAM',
      action: 'REMOVED',
      previousValue: teamId,
    });
  }
};

/** Oldest first, as the history reads top to bottom. */
const list = reads()
  .input(PageInput.extend({ contentId: Id }))
  .handler(async ({ input, context: { tx, member } }) => {
    const after = decodeCursor(input.cursor);
    const rows = await tx
      .select()
      .from(activities)
      .where(
        and(
          eq(activities.orgId, member.orgId),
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
