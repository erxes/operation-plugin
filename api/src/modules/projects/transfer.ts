import { z } from 'zod';
import { PERMISSIONS } from '#/core.ts';
import { PROJECT_STATUSES } from '#/db/projectStatus.ts';
import { teams } from '#/db/schema.ts';
import { tags } from '#/db/org.ts';
import { ProjectStatus } from './schemas.ts';
import { inOrder } from '#/lib/sequence.ts';
import { writes } from '#/orpc.ts';
import { DateInput, Id, Priority } from '#/modules/shared.ts';
import { byName, ImportError, nameKey } from '#/modules/tasks/transfer.ts';
import { createProject } from './projects.ts';

const ImportRow = z.object({
  /** The row's line in the file, for the errors. */
  line: z.number().int().min(1),
  name: z.string().trim().min(1).max(500),
  description: z.string().max(200_000).optional(),
  /** A status, as the UI reads its label: 1 in progress … 6 paused; backlog without. */
  status: ProjectStatus.optional(),
  priority: Priority.optional(),
  /** Teams by name; without them the import's `teamIds`. */
  teamNames: z.array(z.string().trim().max(200)).max(100).optional(),
  leadId: Id.optional(),
  /** Tags by name; unknown ones are left out. */
  tagNames: z.array(z.string().trim().max(100)).max(20).optional(),
  startDate: DateInput.optional(),
  targetDate: DateInput.optional(),
});

/**
 * Import: up to 100 projects at a time. A row names its teams, or gets `teamIds` (the page's
 * team); rows that fail come back with their line and why, the others become projects as if
 * made by hand.
 */
const importProjects = writes(PERMISSIONS.projectCreate)
  .route({
    summary:
      'Import up to 100 rows as projects, matching teams and tags by name; returns the count and failed lines',
  })
  .input(
    z.object({
      teamIds: z.array(Id).max(100).default([]),
      rows: z.array(ImportRow).min(1).max(100),
    }),
  )
  .output(z.object({ created: z.number().int(), errors: z.array(ImportError) }))
  .handler(async ({ input, context: { tx, member } }) => {
    const [teamRows, tagRows] = await Promise.all([
      tx.select({ id: teams.id, name: teams.name }).from(teams),
      tx.select({ id: tags.id, name: tags.name }).from(tags),
    ]);

    const teamByName = byName(teamRows);
    const tagByName = byName(tagRows);
    const known = new Set(teamRows.map((team) => team.id));
    const errors: ImportError[] = [];

    const ready = input.rows.flatMap((row) => {
      const unknown = (row.teamNames ?? []).filter((name) => !teamByName.has(nameKey(name)));

      const teamIds = row.teamNames?.length
        ? row.teamNames.flatMap((name) => teamByName.get(nameKey(name)) ?? [])
        : input.teamIds.filter((id) => known.has(id));

      const problem =
        (unknown.length && `No team named "${unknown.join('", "')}"`) ||
        (!teamIds.length && 'The project needs a team') ||
        (row.startDate && row.targetDate && row.startDate > row.targetDate
          ? 'The start is after the target date'
          : '');

      if (problem) {
        errors.push({ line: row.line, message: problem });

        return [];
      }

      return [{ row, teamIds: [...new Set(teamIds)] }];
    });

    await inOrder(ready, ({ row, teamIds }) =>
      createProject(tx, member, {
        name: row.name,
        description: row.description ?? null,
        status: row.status ?? PROJECT_STATUSES.backlog,
        priority: row.priority,
        teamIds,
        leadId: row.leadId ?? null,
        tagIds: (row.tagNames ?? []).flatMap((name) => tagByName.get(nameKey(name)) ?? []),
        startDate: row.startDate ?? null,
        targetDate: row.targetDate ?? null,
      }),
    );

    return { created: ready.length, errors: errors.toSorted((a, b) => a.line - b.line) };
  });

export const projectTransferProcedures = { import: importProjects };
