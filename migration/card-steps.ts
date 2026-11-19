import type { Db } from 'mongodb';
import { STATUS_TYPES, type statuses, type tags } from '../api/src/db/schema.ts';
import {
  addedStatus,
  type CardExtras,
  ORPHAN_TEAM_ID,
  orphanTeam,
  cardNumber,
  convertBoard,
  convertCard,
  convertPipeline,
  convertStage,
  placeCard,
} from './cards.ts';
import { type Context, type Converted, times } from './convert.ts';
import { copy, read } from './copy.ts';
import { NumberedCard, OldCard, OldTeam, type OldTeamMember } from './documents.ts';
import { cardParts, type From, idOf, type Link, nameOf } from './source.ts';
import { inserts, primer, type Run } from './steps.ts';
import { Target } from './target.ts';

// The 1.x/2.x task cards and what they hang on: labels and tags, pipelines, stages, boards,
// then the cards with their checklists and conformities.

interface TagDoc {
  id: string;
  name: string | null;
  colorCode: string | null;
  isGroup?: boolean | null;
  createdAt: Date | null;
  updatedAt: Date | null;
  from: string;
}

const HEX = /^#[0-9a-f]{6}$/i;

/** An old tag or pipeline label as an Operation tag; names already taken merge into that tag. */
export const convertTag = (
  doc: TagDoc,
  claimed: Set<string>,
  ctx: Context,
): Converted<typeof tags.$inferInsert> => {
  if (doc.isGroup) return { skip: 'tag group: Operation tags have no groups' };

  if (!doc.name) return { skip: 'no name' };

  const name = doc.name.toLowerCase();

  if (ctx.target.tagsByName.has(name) || claimed.has(name)) {
    return { skip: 'merged into the Operation tag with the same name (tasks keep it)' };
  }

  claimed.add(name);

  return {
    row: {
      id: doc.id,
      orgId: ctx.orgId,
      name: doc.name,
      color: doc.colorCode && HEX.test(doc.colorCode) ? doc.colorCode : undefined,
      ...times(doc),
    },
    dropped: [],
  };
};

const byId = (row: { id?: string }) => row.id ?? '';

const docId = (doc: { id: string }) => doc.id;

export const copyTags = async (run: Run) => {
  const { ctx, writer, report, cards } = run;
  const claimed = new Set<string>();

  await copy(
    {
      target: 'operation_tags',
      docs: [...cards.tags.values(), ...cards.labels.values()],
      sourceOf: (doc: TagDoc) => doc.from,
      keyOfDoc: docId,
      keyOfRow: byId,
      exists: (id) => ctx.target.tags.has(id),
      convert: (doc) => convertTag(doc, claimed, ctx),
      insert: inserts(writer).tags,
      copied: (row) => ctx.target.addTag(byId(row), row.name),
    },
    writer,
    report,
  );
};

/**
 * Inserts rows the importer makes itself (no old document has them), reported under `source`
 * with `note` saying what they are.
 */
const addRows = async <R extends { id?: string }>(
  run: Run,
  added: { source: string; target: string; note: string },
  rows: R[],
  table: {
    insert: (rows: R[]) => Promise<string[]>;
    exists: (id: string) => boolean;
    copied: (row: R) => void;
  },
) => {
  const { report, writer } = run;
  const fresh = rows.filter((row) => !table.exists(byId(row)));

  report.note(added.source, added.target, added.note, rows.length);
  report.existing(added.source, rows.length - fresh.length);

  const { copied, refused } = await writer.insert(fresh, table.insert, byId);

  for (const row of fresh) {
    if (copied.has(byId(row))) table.copied(row);
    else
      report.skip(added.source, byId(row), refused.get(byId(row)) ?? 'clashes with a unique key');
  }

  report.copied(added.source, copied.size);
};

export const copyPipelines = async (run: Run) => {
  const { ctx, writer, report, cards } = run;

  const teamTable = {
    insert: inserts(writer).teams,
    exists: (id: string) => ctx.target.teams.has(id),
    copied: (row: { id?: string }) => ctx.target.teams.add(byId(row)),
  };

  await copy(
    {
      target: 'operation_teams',
      docs: cards.pipelines.values(),
      sourceOf: (doc) => doc.from,
      keyOfDoc: docId,
      keyOfRow: byId,
      ...teamTable,
      convert: (doc) => convertPipeline(doc, ctx),
    },
    writer,
    report,
  );

  await addRows(
    run,
    {
      source: 'team added for cards without a pipeline',
      target: 'operation_teams',
      note: `${cards.orphans} cards point at a stage no collection has; they go to this team`,
    },
    cards.orphans > 0 ? [orphanTeam(ctx)] : [],
    teamTable,
  );
};

/** One member document per id a team or pipeline lists, each counted under `source`. */
function* listedMembers(
  docs: Iterable<{ id: string; memberIds: string[] }>,
  source: (doc: { id: string }) => string,
  run: Run,
): Generator<OldTeamMember & { from: string }> {
  for (const doc of docs) {
    const from = source(doc);

    run.report.source(from, 'operation_team_members');

    for (const memberId of doc.memberIds) {
      run.report.seen(from, 'operation_team_members');
      yield {
        id: `${doc.id}/${memberId}`,
        teamId: doc.id,
        memberId,
        role: null,
        createdAt: null,
        updatedAt: null,
        from,
      };
    }
  }
}

/** Members of the old 3.x teams' own `memberIds` and of each pipeline. */
export const copyListedMembers = async (run: Run) => {
  const { ctx, writer, report, cards } = run;

  const teamDocs = await run.mongo.main
    .collection('operation_teams')
    .find({ 'memberIds.0': { $exists: true } })
    .toArray();

  report.source('erxes.operation_teams.memberIds', 'operation_team_members');

  const members = [
    ...listedMembers(
      teamDocs.flatMap((raw) => {
        const parsed = OldTeam.safeParse(raw);

        return parsed.success ? [parsed.data] : [];
      }),
      () => 'erxes.operation_teams.memberIds',
      run,
    ),
    ...listedMembers(
      cards.pipelines.values(),
      (doc) => `${cards.pipelines.get(doc.id)?.from ?? ''}.memberIds`,
      run,
    ),
  ];

  await copy(
    {
      target: 'operation_team_members',
      docs: members,
      sourceOf: (doc) => doc.from,
      keyOfRow: (row) => Target.memberKey(row.teamId, row.memberId),
      exists: (key) => ctx.target.members.has(key),
      prime: primer(run, (doc: { memberId: string | null }) => [['user', [doc.memberId]]]),
      convert: (doc) => {
        if (!doc.teamId || !ctx.target.teams.has(doc.teamId)) return { skip: 'team not found' };

        return doc.memberId
          ? {
              row: {
                teamId: doc.teamId,
                memberId: ctx.idOf('user', doc.memberId),
                orgId: ctx.orgId,
              },
              dropped: [],
            }
          : { skip: 'no member' };
      },
      insert: inserts(writer).teamMembers,
      copied: (row) => ctx.target.members.add(Target.memberKey(row.teamId, row.memberId)),
    },
    writer,
    report,
  );
};

/** Each pipeline's done status: its first done stage that was copied, else the one the importer adds. */
const doneStatuses = (run: Run) => {
  const done = new Map<string, { id: string; order: number }>();

  for (const [stageId, info] of run.cards.stageInfo) {
    const order = run.cards.stages.get(stageId)?.order ?? 0;
    const current = done.get(info.pipelineId);

    if (
      info.type === STATUS_TYPES.completed &&
      run.ctx.target.statuses.has(stageId) &&
      (!current || order < current.order)
    ) {
      done.set(info.pipelineId, { id: stageId, order });
    }
  }

  return new Map([...done].map(([pipelineId, { id }]) => [pipelineId, id]));
};

export const copyStages = async (run: Run) => {
  const { ctx, writer, report, cards } = run;

  const copyStatus = (row: typeof statuses.$inferInsert) =>
    ctx.target.statuses.set(byId(row), {
      teamId: row.teamId,
      type: row.type,
      order: row.order ?? 0,
    });

  await copy(
    {
      target: 'operation_statuses',
      docs: cards.stages.values(),
      sourceOf: (doc) => doc.from,
      keyOfDoc: docId,
      keyOfRow: byId,
      exists: (id) => ctx.target.statuses.has(id),
      convert: (doc) => {
        const info = cards.stageInfo.get(doc.id);

        return info ? convertStage(doc, info.type, ctx) : { skip: 'no pipeline' };
      },
      insert: inserts(writer).statuses,
      copied: copyStatus,
    },
    writer,
    report,
  );

  // Done and archived cards need a status of that type in their pipeline's team.
  const done = doneStatuses(run);
  const added: (typeof statuses.$inferInsert)[] = [];

  const lastOrder = (teamId: string) =>
    Math.max(
      0,
      ...[...ctx.target.statuses.values()].filter((s) => s.teamId === teamId).map((s) => s.order),
    );

  for (const pipelineId of new Set([...cards.needsDone, ...cards.needsArchived])) {
    if (!ctx.target.teams.has(pipelineId)) continue;

    const last = lastOrder(pipelineId);

    if (cards.needsDone.has(pipelineId) && !done.has(pipelineId)) {
      added.push(addedStatus(pipelineId, 'done', last + 1, ctx));
    }

    if (cards.needsArchived.has(pipelineId))
      added.push(addedStatus(pipelineId, 'archived', last + 2, ctx));
  }

  if (ctx.target.teams.has(ORPHAN_TEAM_ID)) {
    added.push(
      addedStatus(ORPHAN_TEAM_ID, 'todo', 0, ctx),
      addedStatus(ORPHAN_TEAM_ID, 'done', 1, ctx),
      addedStatus(ORPHAN_TEAM_ID, 'archived', 2, ctx),
    );
  }

  await addRows(
    run,
    {
      source: 'statuses added for done, archived and pipeline-less cards',
      target: 'operation_statuses',
      note: 'a done status for each pipeline with complete cards and no done stage, an archived status for each pipeline with archived cards, and three for the team of cards without a pipeline',
    },
    added,
    {
      insert: inserts(writer).statuses,
      exists: (id: string) => ctx.target.statuses.has(id),
      copied: copyStatus,
    },
  );
};

export const copyBoards = async (run: Run) => {
  const { ctx, writer, report, cards } = run;
  const pipelinesOf = Map.groupBy(cards.pipelines.values(), (pipeline) => pipeline.boardId ?? '');

  await copy(
    {
      target: 'operation_projects',
      docs: cards.boards.values(),
      sourceOf: (doc) => doc.from,
      keyOfDoc: docId,
      keyOfRow: byId,
      exists: (id) => ctx.target.projects.has(id),
      prime: primer(run, (doc: { userId: string | null }) => [['user', [doc.userId]]]),
      convert: (doc) => {
        const teamIds = (pipelinesOf.get(doc.id) ?? [])
          .map((pipeline) => pipeline.id)
          .filter((id) => ctx.target.teams.has(id));

        return convertBoard(doc, teamIds, ctx);
      },
      insert: inserts(writer).projects,
      copied: (row) => ctx.target.projects.add(byId(row)),
    },
    writer,
    report,
  );
};

/** Customers and companies that the old databases still hold, of those `ids` names. */
const stillThere = async (dbs: Db[], collection: string, ids: string[]) => {
  const found = new Set<string>();

  for (const db of dbs) {
    for (let start = 0; start < ids.length; start += 1000) {
      const chunk = ids.slice(start, start + 1000);

      for await (const doc of db
        .collection<{ _id: string }>(collection)
        .find({ _id: { $in: chunk } }, { projection: { _id: 1 } })) {
        found.add(idOf(doc));
      }
    }
  }

  return found;
};

type LinkFate = { kept: true } | { kept: false; reason: string };

/**
 * A card's customers and companies, its own fields first, then its conformities in order, and
 * what happens to each conformity: the task keeps one customer and one company.
 */
export const contactsOf = (
  card: Pick<OldCard, 'customerIds' | 'companyIds'>,
  links: Link[],
  existing: { customers: Set<string>; companies: Set<string> },
) => {
  const customerIds = [...card.customerIds];
  const companyIds = [...card.companyIds];
  const fates = new Map<string, LinkFate>();

  for (const link of links) {
    const [list, known] =
      link.type === 'customer'
        ? [customerIds, existing.customers]
        : link.type === 'company'
          ? [companyIds, existing.companies]
          : [null, null];

    if (!list || !known) {
      fates.set(link.id, { kept: false, reason: `Operation tasks have no ${link.type} link` });
    } else if (!known.has(link.otherId)) {
      fates.set(link.id, { kept: false, reason: `${link.type} not found` });
    } else if (list.length > 0 && list[0] !== link.otherId) {
      fates.set(link.id, {
        kept: false,
        reason: `the task keeps one ${link.type}; an earlier one is kept`,
      });
    } else {
      if (list.length === 0) list.push(link.otherId);
      fates.set(link.id, { kept: true });
    }
  }

  return { customerIds, companyIds, fates };
};

/** Cards from every source, oldest first; an `_id` an earlier collection had is reported. */
async function* cardDocs(run: Run, seen: Set<string>) {
  for (const part of cardParts(run.mongo)) {
    const name = nameOf(part);
    const found = part.db.collection(part.collection).find().sort({ createdAt: 1, _id: 1 });

    for await (const doc of read(
      run.limit ? found.limit(run.limit) : found,
      OldCard,
      name,
      'operation_tasks',
      run.report,
    )) {
      if (seen.has(doc.id)) {
        run.report.skip(name, doc.id, 'same id in an earlier card collection');
        continue;
      }

      seen.add(doc.id);
      yield { ...doc, from: name };
    }
  }
}

/** Reserves the numbers cards carry in their pipelines' teams. */
const reserveCardNumbers = async (run: Run) => {
  for (const part of cardParts(run.mongo)) {
    const docs = part.db
      .collection(part.collection)
      .find({}, { projection: { stageId: 1, number: 1 } });

    for await (const raw of docs) {
      const parsed = NumberedCard.safeParse(raw);

      const stage =
        parsed.success && parsed.data.stageId
          ? run.cards.stageInfo.get(parsed.data.stageId)
          : undefined;

      if (parsed.success && stage)
        run.ctx.target.taskNumbers.reserve(stage.pipelineId, cardNumber(parsed.data.number));
    }
  }
};

export const copyCards = async (run: Run) => {
  const { ctx, writer, report, cards } = run;
  const before = new Set(ctx.target.tasks);

  await reserveCardNumbers(run);

  const done = doneStatuses(run);
  const dbs = [run.mongo.main, run.mongo.office];
  const linked = [...cards.links.values()].flat();

  const existing = {
    customers: await stillThere(
      dbs,
      'customers',
      linked.filter((l) => l.type === 'customer').map((l) => l.otherId),
    ),
    companies: await stillThere(
      dbs,
      'companies',
      linked.filter((l) => l.type === 'company').map((l) => l.otherId),
    ),
  };

  const fates = new Map<string, LinkFate>();
  const readIds = new Set<string>();

  const extrasOf = (card: From<OldCard>): CardExtras => {
    const contacts = contactsOf(card, cards.links.get(card.id) ?? [], existing);

    for (const [id, fate] of contacts.fates) fates.set(id, fate);

    return {
      checklists: (cards.checklists.get(card.id) ?? []).map(({ checklist, items }) => ({
        title: checklist.title,
        items: items.flatMap((item) =>
          item.content ? [{ content: item.content, checked: item.isChecked ?? false }] : [],
        ),
      })),
      customerIds: contacts.customerIds,
      companyIds: contacts.companyIds,
    };
  };

  const copiedIds = await copy(
    {
      target: 'operation_tasks',
      docs: cardDocs(run, readIds),
      sourceOf: (doc) => doc.from,
      keyOfDoc: docId,
      keyOfRow: byId,
      exists: (id) => ctx.target.tasks.has(id),
      prime: primer(run, (card: From<OldCard>) => [
        ['user', [card.userId, card.assignedUserIds[0] ?? null]],
        [
          'customer',
          [
            ...card.customerIds,
            ...(cards.links.get(card.id) ?? [])
              .filter((l) => l.type === 'customer')
              .map((l) => l.otherId),
          ],
        ],
        [
          'company',
          [
            ...card.companyIds,
            ...(cards.links.get(card.id) ?? [])
              .filter((l) => l.type === 'company')
              .map((l) => l.otherId),
          ],
        ],
        ['field', (card.customFieldsData ?? []).map((value) => value.field)],
      ]),
      convert: (card) => {
        const place = placeCard(card, cards.stageInfo, done, ctx);

        return 'skip' in place ? place : convertCard(card, place, extrasOf(card), ctx);
      },
      insert: inserts(writer).tasks,
      copied: (row) => ctx.target.tasks.add(byId(row)),
    },
    writer,
    report,
  );

  reportAttached(run, { copiedIds, before, readIds, fates });
};

/** How each checklist, item and conformity fared: with its task, or why not. */
const reportAttached = (
  run: Run,
  outcome: {
    copiedIds: Set<string>;
    before: Set<string>;
    readIds: Set<string>;
    fates: Map<string, LinkFate>;
  },
) => {
  const { report, cards } = run;

  const fateOfTask = (taskId: string) => {
    if (outcome.copiedIds.has(taskId)) return 'copied';

    if (outcome.before.has(taskId)) return 'existing';

    if (outcome.readIds.has(taskId)) return 'its task was skipped';

    return run.limit ? 'its task was not read (--limit)' : 'its task is in no card collection';
  };

  const tell = (source: string, id: string, fate: string) => {
    if (fate === 'copied') report.copied(source, 1);
    else if (fate === 'existing') report.existing(source, 1);
    else report.skip(source, id, fate);
  };

  for (const [taskId, lists] of cards.checklists) {
    const fate = fateOfTask(taskId);

    for (const { checklist, items } of lists) {
      tell(checklist.from, checklist.id, fate);

      for (const item of items) {
        tell(item.from, item.id, item.content ? fate : 'no text');
      }
    }
  }

  for (const [taskId, links] of cards.links) {
    const fate = fateOfTask(taskId);

    for (const link of links) {
      const linkFate = outcome.fates.get(link.id);

      if (fate !== 'copied' || !linkFate) tell(link.from, link.id, fate);
      else if (linkFate.kept) report.copied(link.from, 1);
      else report.skip(link.from, link.id, linkFate.reason);
    }
  }
};
