import type { Document, Filter } from 'mongodb';
import {
  cycles,
  milestones,
  projects,
  statuses,
  tags,
  tasks,
  teamMembers,
  teams,
  templates,
  triages,
} from '../api/src/db/schema.ts';
import {
  type Context,
  convertCycle,
  convertMilestone,
  convertProject,
  convertStatus,
  convertTask,
  convertTeam,
  convertTeamMember,
  convertTemplate,
  convertTriage,
  type Kind,
} from './convert.ts';
import { copy, read } from './copy.ts';
import {
  OldCycle,
  OldMilestone,
  OldProject,
  OldStatus,
  OldTask,
  OldTeam,
  OldTeamMember,
  OldTemplate,
  OldTriage,
  Numbered,
} from './documents.ts';
import type { IdMap } from './id-map.ts';
import type { Report } from './report.ts';
import type { CardSource, Mongo } from './source.ts';
import { Target } from './target.ts';
import type { Writer } from './writer.ts';
import type { Numbers } from './target.ts';

// One step per source collection, in reference order: tags, teams, members, statuses,
// projects, milestones, cycles, tasks, triages, templates. `--only <step>` runs one; the
// references it needs are read from what the tables already hold.

export interface Run {
  mongo: Mongo;
  writer: Writer;
  report: Report;
  ctx: Context;
  ids: IdMap;
  cards: CardSource;
  limit: number | undefined;
}

/** A collection of the main database, read in `_id` order, at most `limit` documents. */
const cursor = (run: Run, collection: string, filter: Filter<Document> = {}) => {
  const found = run.mongo.main.collection(collection).find(filter).sort({ _id: 1 });

  return run.limit ? found.limit(run.limit) : found;
};

/** Primes `id_map` lookups for the ids each document names. */
export const primer =
  <D>(run: Run, pick: (doc: D) => [Kind, (string | null)[]][]) =>
  async (docs: D[]) => {
    const wanted = new Map<Kind, Set<string>>();

    for (const doc of docs) {
      for (const [kind, list] of pick(doc)) {
        const set = wanted.get(kind) ?? new Set<string>();

        for (const id of list) if (id) set.add(id);
        wanted.set(kind, set);
      }
    }

    for (const [kind, set] of wanted) await run.ids.prime(kind, set);
  };

/** Reserves the numbers a collection's documents carry in their teams (`Numbers`). */
const reserveNumbers = async (run: Run, collection: string, numbers: Numbers) => {
  const docs = run.mongo.main
    .collection(collection)
    .find({}, { projection: { teamId: 1, number: 1 } });

  for await (const raw of docs) {
    const parsed = Numbered.safeParse(raw);

    if (parsed.success && parsed.data.teamId)
      numbers.reserve(parsed.data.teamId, parsed.data.number);
  }
};

const keys = (rows: { key: string }[]) => rows.map(({ key }) => key);

/** Inserters per table: each skips rows that clash and answers the keys it added. */
export const inserts = (writer: Writer) => ({
  tags: (rows: (typeof tags.$inferInsert)[]) =>
    writer.db
      .insert(tags)
      .values(rows)
      .onConflictDoNothing()
      .returning({ key: tags.id })
      .then(keys),
  teams: (rows: (typeof teams.$inferInsert)[]) =>
    writer.db
      .insert(teams)
      .values(rows)
      .onConflictDoNothing()
      .returning({ key: teams.id })
      .then(keys),
  teamMembers: (rows: (typeof teamMembers.$inferInsert)[]) =>
    writer.db
      .insert(teamMembers)
      .values(rows)
      .onConflictDoNothing()
      .returning({ teamId: teamMembers.teamId, memberId: teamMembers.memberId })
      .then((added) => added.map((row) => Target.memberKey(row.teamId, row.memberId))),
  statuses: (rows: (typeof statuses.$inferInsert)[]) =>
    writer.db
      .insert(statuses)
      .values(rows)
      .onConflictDoNothing()
      .returning({ key: statuses.id })
      .then(keys),
  projects: (rows: (typeof projects.$inferInsert)[]) =>
    writer.db
      .insert(projects)
      .values(rows)
      .onConflictDoNothing()
      .returning({ key: projects.id })
      .then(keys),
  milestones: (rows: (typeof milestones.$inferInsert)[]) =>
    writer.db
      .insert(milestones)
      .values(rows)
      .onConflictDoNothing()
      .returning({ key: milestones.id })
      .then(keys),
  cycles: (rows: (typeof cycles.$inferInsert)[]) =>
    writer.db
      .insert(cycles)
      .values(rows)
      .onConflictDoNothing()
      .returning({ key: cycles.id })
      .then(keys),
  tasks: (rows: (typeof tasks.$inferInsert)[]) =>
    writer.db
      .insert(tasks)
      .values(rows)
      .onConflictDoNothing()
      .returning({ key: tasks.id })
      .then(keys),
  triages: (rows: (typeof triages.$inferInsert)[]) =>
    writer.db
      .insert(triages)
      .values(rows)
      .onConflictDoNothing()
      .returning({ key: triages.id })
      .then(keys),
  templates: (rows: (typeof templates.$inferInsert)[]) =>
    writer.db
      .insert(templates)
      .values(rows)
      .onConflictDoNothing()
      .returning({ key: templates.id })
      .then(keys),
});

const byId = (row: { id?: string }) => row.id ?? '';

const docId = (doc: { id: string }) => doc.id;

export const copyTeams = async (run: Run) => {
  const { ctx, writer, report } = run;
  const source = 'erxes.operation_teams';

  await copy(
    {
      target: 'operation_teams',
      docs: read(cursor(run, 'operation_teams'), OldTeam, source, 'operation_teams', report),
      sourceOf: () => source,
      keyOfDoc: docId,
      keyOfRow: byId,
      exists: (id) => ctx.target.teams.has(id),
      convert: (doc) => convertTeam(doc, ctx),
      insert: inserts(writer).teams,
      copied: (row) => ctx.target.teams.add(byId(row)),
    },
    writer,
    report,
  );
};

const memberCopy = (run: Run) => ({
  target: 'operation_team_members',
  keyOfRow: (row: typeof teamMembers.$inferInsert) => Target.memberKey(row.teamId, row.memberId),
  exists: (key: string) => run.ctx.target.members.has(key),
  prime: primer(run, (doc: { memberId: string | null }) => [['user', [doc.memberId]]]),
  convert: (doc: OldTeamMember) => convertTeamMember(doc, run.ctx),
  insert: inserts(run.writer).teamMembers,
  copied: (row: typeof teamMembers.$inferInsert) =>
    run.ctx.target.members.add(Target.memberKey(row.teamId, row.memberId)),
});

export const copyTeamMembers = async (run: Run) => {
  const { writer, report } = run;
  const source = 'erxes.operation_team_members';

  await copy(
    {
      ...memberCopy(run),
      docs: read(
        cursor(run, 'operation_team_members'),
        OldTeamMember,
        source,
        'operation_team_members',
        report,
      ),
      sourceOf: () => source,
    },
    writer,
    report,
  );
};

export const copyStatuses = async (run: Run) => {
  const { ctx, writer, report } = run;
  const source = 'erxes.operation_statuses';

  await copy(
    {
      target: 'operation_statuses',
      docs: read(
        cursor(run, 'operation_statuses'),
        OldStatus,
        source,
        'operation_statuses',
        report,
      ),
      sourceOf: () => source,
      keyOfDoc: docId,
      keyOfRow: byId,
      exists: (id) => ctx.target.statuses.has(id),
      convert: (doc) => convertStatus(doc, ctx),
      insert: inserts(writer).statuses,
      copied: (row) =>
        ctx.target.statuses.set(byId(row), {
          teamId: row.teamId,
          type: row.type,
          order: row.order ?? 0,
        }),
    },
    writer,
    report,
  );
};

export const copyProjects = async (run: Run) => {
  const { ctx, writer, report } = run;
  const source = 'erxes.operation_projects';

  await copy(
    {
      target: 'operation_projects',
      docs: read(
        cursor(run, 'operation_projects'),
        OldProject,
        source,
        'operation_projects',
        report,
      ),
      sourceOf: () => source,
      keyOfDoc: docId,
      keyOfRow: byId,
      exists: (id) => ctx.target.projects.has(id),
      prime: primer(run, (doc: OldProject) => [
        ['user', [doc.leadId, doc.createdBy, ...doc.memberIds]],
        ['customer', [doc.customerId]],
        ['company', [doc.companyId]],
      ]),
      convert: (doc) => convertProject(doc, ctx),
      insert: inserts(writer).projects,
      copied: (row) => ctx.target.projects.add(byId(row)),
    },
    writer,
    report,
  );
};

export const copyMilestones = async (run: Run) => {
  const { ctx, writer, report } = run;
  const source = 'erxes.operation_milestones';

  await copy(
    {
      target: 'operation_milestones',
      docs: read(
        cursor(run, 'operation_milestones'),
        OldMilestone,
        source,
        'operation_milestones',
        report,
      ),
      sourceOf: () => source,
      keyOfDoc: docId,
      keyOfRow: byId,
      exists: (id) => ctx.target.milestones.has(id),
      prime: primer(run, (doc: OldMilestone) => [['user', [doc.createdBy]]]),
      convert: (doc) => convertMilestone(doc, ctx),
      insert: inserts(writer).milestones,
      copied: (row) => ctx.target.milestones.add(byId(row)),
    },
    writer,
    report,
  );
};

export const copyCycles = async (run: Run) => {
  const { ctx, writer, report } = run;

  await reserveNumbers(run, 'operation_cycles', ctx.target.cycleNumbers);
  const source = 'erxes.operation_cycles';

  await copy(
    {
      target: 'operation_cycles',
      // In start order, so renumbered cycles follow the ones before them.
      docs: read(
        run.mongo.main.collection('operation_cycles').find().sort({ startDate: 1, _id: 1 }),
        OldCycle,
        source,
        'operation_cycles',
        report,
      ),
      sourceOf: () => source,
      keyOfDoc: docId,
      keyOfRow: byId,
      exists: (id) => ctx.target.cycles.has(id),
      convert: (doc) => convertCycle(doc, ctx),
      insert: inserts(writer).cycles,
      copied: (row) => ctx.target.cycles.add(byId(row)),
    },
    writer,
    report,
  );
};

export const copyTasks = async (run: Run) => {
  const { ctx, writer, report } = run;

  await reserveNumbers(run, 'operation_tasks', ctx.target.taskNumbers);
  const source = 'erxes.operation_tasks';

  await copy(
    {
      target: 'operation_tasks',
      // In number order, so a task keeps its number before a later one claims it.
      docs: read(
        run.mongo.main.collection('operation_tasks').find().sort({ teamId: 1, number: 1, _id: 1 }),
        OldTask,
        source,
        'operation_tasks',
        report,
      ),
      sourceOf: () => source,
      keyOfDoc: docId,
      keyOfRow: byId,
      exists: (id) => ctx.target.tasks.has(id),
      prime: primer(run, (doc: OldTask) => [
        ['user', [doc.assigneeId, doc.createdBy]],
        ['customer', [doc.customerId]],
        ['company', [doc.companyId]],
      ]),
      convert: (doc) => convertTask(doc, ctx),
      insert: inserts(writer).tasks,
      copied: (row) => ctx.target.tasks.add(byId(row)),
    },
    writer,
    report,
  );
};

export const copyTriages = async (run: Run) => {
  const { ctx, writer, report } = run;

  await reserveNumbers(run, 'operation_triages', ctx.target.triageNumbers);
  const source = 'erxes.operation_triages';

  await copy(
    {
      target: 'operation_triages',
      docs: read(
        run.mongo.main
          .collection('operation_triages')
          .find()
          .sort({ teamId: 1, number: 1, _id: 1 }),
        OldTriage,
        source,
        'operation_triages',
        report,
      ),
      sourceOf: () => source,
      keyOfDoc: docId,
      keyOfRow: byId,
      exists: (id) => ctx.target.triages.has(id),
      prime: primer(run, (doc: OldTriage) => [
        ['user', [doc.createdBy]],
        ['customer', [doc.customerId]],
        ['company', [doc.companyId]],
      ]),
      convert: (doc) => convertTriage(doc, ctx),
      insert: inserts(writer).triages,
      copied: (row) => ctx.target.triages.add(byId(row)),
    },
    writer,
    report,
  );
};

export const copyTemplates = async (run: Run) => {
  const { ctx, writer, report } = run;
  const source = 'erxes.operation_templates';

  await copy(
    {
      target: 'operation_templates',
      docs: read(
        cursor(run, 'operation_templates'),
        OldTemplate,
        source,
        'operation_templates',
        report,
      ),
      sourceOf: () => source,
      keyOfDoc: docId,
      keyOfRow: byId,
      exists: (id) => ctx.target.templates.has(id),
      prime: primer(run, (doc: OldTemplate) => [['user', [doc.createdBy]]]),
      convert: (doc) => convertTemplate(doc, ctx),
      insert: inserts(writer).templates,
      copied: (row) => ctx.target.templates.add(byId(row)),
    },
    writer,
    report,
  );
};
