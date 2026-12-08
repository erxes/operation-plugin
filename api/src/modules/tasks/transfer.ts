import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { PERMISSIONS } from '#/core.ts';
import type { Tx } from '#/db/client.ts';
import { projects, statuses, tags, tasks, teams } from '#/db/schema.ts';
import { inOrder } from '#/lib/sequence.ts';
import { reads, writes } from '#/orpc.ts';
import { DateInput, Id, Priority } from '#/modules/shared.ts';
import { createTask } from './service.ts';
import { TaskFilter, taskConditions } from './tasks.ts';

/** Names match whatever the case and spaces around them. */
export const nameKey = (name: string) => name.trim().toLowerCase();

/** A row the import could not use, by its line in the file. */
export const ImportError = z.object({ line: z.number().int(), message: z.string() });

export type ImportError = z.infer<typeof ImportError>;

/** A task as a spreadsheet row: its people by id, its status, team, project and tags by name. */
const ExportRow = z.object({
  id: z.string(),
  number: z.number().int(),
  team: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  status: z.string(),
  priority: z.number().int(),
  assigneeId: z.string().nullable(),
  project: z.string().nullable(),
  tags: z.array(z.string()),
  startDate: z.date().nullable(),
  targetDate: z.date().nullable(),
  estimatePoint: z.number().int().nullable(),
  createdAt: z.date(),
});

/**
 * Export: the tasks a list's filters match, newest first, up to 1000 a page with names in
 * place of ids (people stay ids: core has their names).
 */
const exportTasks = reads(PERMISSIONS.taskView)
  .route({
    summary:
      'Export the tasks a filter matches as rows with team, status, project and tag names, newest first, 1000 a page',
  })
  .input(
    TaskFilter.extend({
      cursor: Id.optional(),
      limit: z.number().int().min(1).max(1000).default(1000),
    }),
  )
  .output(z.object({ items: z.array(ExportRow), nextCursor: z.string().nullable() }))
  .handler(async ({ input, context: { tx, member } }) => {
    const [after] = input.cursor
      ? await tx
          .select({ createdAt: tasks.createdAt, number: tasks.number })
          .from(tasks)
          .where(eq(tasks.id, input.cursor))
      : [];

    const rows = await tx
      .select({
        id: tasks.id,
        number: tasks.number,
        team: teams.name,
        name: tasks.name,
        description: tasks.description,
        status: statuses.name,
        priority: tasks.priority,
        assigneeId: tasks.assigneeId,
        project: projects.name,
        tags: sql<string[]>`coalesce((
          select array_agg(${tags.name} order by lower(${tags.name}))
          from ${tags} where ${tags.id} = any(${tasks.tagIds})
        ), '{}')`,
        startDate: tasks.startDate,
        targetDate: tasks.targetDate,
        estimatePoint: tasks.estimatePoint,
        createdAt: tasks.createdAt,
      })
      .from(tasks)
      .innerJoin(teams, eq(teams.id, tasks.teamId))
      .innerJoin(statuses, eq(statuses.id, tasks.statusId))
      .leftJoin(projects, eq(projects.id, tasks.projectId))
      .where(
        and(
          taskConditions(member.userId, input),
          after && input.cursor
            ? sql`(${tasks.createdAt}, ${tasks.number}, ${tasks.id}) < (${after.createdAt}, ${after.number}, ${input.cursor})`
            : undefined,
        ),
      )
      // Tasks made in one transaction (an import) share created_at: the team's number orders them.
      .orderBy(desc(tasks.createdAt), desc(tasks.number), desc(tasks.id))
      .limit(input.limit + 1);

    const items = rows.slice(0, input.limit);

    return { items, nextCursor: rows.length > input.limit ? (items.at(-1)?.id ?? null) : null };
  });

const ImportRow = z.object({
  /** The row's line in the file, for the errors. */
  line: z.number().int().min(1),
  name: z.string().trim().min(1).max(500),
  description: z.string().max(200_000).optional(),
  /** One of the team's statuses; without it the team's first to-do status. */
  statusName: z.string().trim().max(200).optional(),
  priority: Priority.optional(),
  assigneeId: Id.optional(),
  /** One of the team's projects. */
  projectName: z.string().trim().max(500).optional(),
  /** Tags by name; unknown ones are left out. */
  tagNames: z.array(z.string().trim().max(100)).max(20).optional(),
  startDate: DateInput.optional(),
  targetDate: DateInput.optional(),
  estimatePoint: z.number().int().min(0).max(1000).optional(),
});

/** Ids by lower-case name. */
export const byName = (rows: { id: string; name: string }[]) =>
  new Map(rows.map((row) => [nameKey(row.name), row.id]));

/** Statuses, projects and tags of the team by lower-case name. */
const namesOf = async (tx: Tx, teamId: string) => {
  const [statusRows, projectRows, tagRows] = await Promise.all([
    tx
      .select({ id: statuses.id, name: statuses.name })
      .from(statuses)
      .where(eq(statuses.teamId, teamId))
      .orderBy(asc(statuses.order)),
    tx
      .select({ id: projects.id, name: projects.name })
      .from(projects)
      .where(sql`${teamId} = any(${projects.teamIds})`),
    tx.select({ id: tags.id, name: tags.name }).from(tags),
  ]);

  return { statuses: byName(statusRows), projects: byName(projectRows), tags: byName(tagRows) };
};

/**
 * Import: up to 100 rows at a time into a team. Each row is checked on its own and the ones
 * that fail come back with their line and why; the others become tasks, numbered and
 * announced as if made by hand.
 */
const importTasks = writes(PERMISSIONS.taskCreate)
  .route({
    summary:
      'Import up to 100 rows as tasks into a team, matching status, project and tags by name; returns the count and failed lines',
  })
  .input(z.object({ teamId: Id, rows: z.array(ImportRow).min(1).max(100) }))
  .output(z.object({ created: z.number().int(), errors: z.array(ImportError) }))
  .handler(async ({ input, context: { tx, member } }) => {
    const names = await namesOf(tx, input.teamId);
    const errors: ImportError[] = [];

    const ready = input.rows.flatMap((row) => {
      const statusId = row.statusName ? names.statuses.get(nameKey(row.statusName)) : undefined;
      const projectId = row.projectName ? names.projects.get(nameKey(row.projectName)) : undefined;

      const problem =
        (row.statusName && !statusId && `No status named "${row.statusName}"`) ||
        (row.projectName && !projectId && `No project named "${row.projectName}" in the team`) ||
        (row.startDate && row.targetDate && row.startDate > row.targetDate
          ? 'The start is after the target date'
          : '');

      if (problem) {
        errors.push({ line: row.line, message: problem });

        return [];
      }

      return [{ row, statusId, projectId }];
    });

    // One at a time: each takes the team's next number. Discord hears nothing of an import.
    await inOrder(ready, ({ row, statusId, projectId }) =>
      createTask(
        tx,
        member,
        {
          teamId: input.teamId,
          name: row.name,
          description: row.description ?? null,
          statusId,
          priority: row.priority,
          assigneeId: row.assigneeId ?? null,
          projectId: projectId ?? null,
          tagIds: (row.tagNames ?? []).flatMap((name) => names.tags.get(nameKey(name)) ?? []),
          startDate: row.startDate ?? null,
          targetDate: row.targetDate ?? null,
          estimatePoint: row.estimatePoint ?? null,
        },
        { skipDiscord: true },
      ),
    );

    return { created: ready.length, errors: errors.toSorted((a, b) => a.line - b.line) };
  });

export const taskTransferProcedures = { export: exportTasks, import: importTasks };
