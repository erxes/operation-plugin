import type { Db, Document, Filter } from 'mongodb';
import type { z } from 'zod';
import { STATUS_TYPES } from '../api/src/db/schema.ts';
import { type StageInfo, stageTypes } from './cards.ts';
import {
  OldBoard,
  OldChecklist,
  OldChecklistItem,
  OldConformity,
  OldLabel,
  OldPipeline,
  OldStage,
  OldTag,
} from './documents.ts';
import type { Report } from './report.ts';

// The old data the 1.x cards need, read once: boards, pipelines, stages, labels, tags,
// checklists and conformities. The same rows sit in several collections (`tasks_stages`,
// `stages` of type task, and the old v1 copy `erxes_office.stages`); the first copy of an `_id`
// wins, in the order listed, and the later ones are reported as duplicates.

export interface Mongo {
  main: Db;
  office: Db;
}

/** One collection to read, named in the report as `<database>.<collection>`. */
export interface Part {
  db: Db;
  collection: string;
  filter?: Filter<Document>;
}

export const nameOf = (part: Part) => `${part.db.databaseName}.${part.collection}`;

/** A raw document's `_id` for the report. */
export const idOf = ({ _id: id }: Document) => String(id);

export type From<D> = D & { from: string };

/** The first problem zod found, for the report. */
export const unreadable = (error: z.ZodError) => {
  const [issue] = error.issues;

  return `unreadable: ${issue ? `${issue.path.join('.')} ${issue.message}` : error.message}`;
};

/** Reads the parts in order into one map by `_id`, reporting duplicates and unreadable documents. */
const readUnion = async <D extends { id: string }>(
  parts: Part[],
  reader: z.ZodType<D>,
  target: string,
  report: Report,
) => {
  const docs = new Map<string, From<D>>();

  for (const part of parts) {
    const name = nameOf(part);

    report.source(name, target);

    for await (const raw of part.db.collection(part.collection).find(part.filter ?? {})) {
      report.seen(name, target);

      const parsed = reader.safeParse(raw);

      if (!parsed.success) {
        report.skip(name, idOf(raw), unreadable(parsed.error));
        continue;
      }

      const earlier = docs.get(parsed.data.id);

      if (earlier) {
        report.skip(name, parsed.data.id, `same id in ${earlier.from}`);
        continue;
      }

      docs.set(parsed.data.id, { ...parsed.data, from: name });
    }
  }

  return docs;
};

const TASK = { type: 'task' };

/** Checklist content types that mean a task card. */
const TASK_TYPES = ['task', 'cards:task'];

/** Tag types whose tags belong to Operation's tasks and projects. */
const OPERATION_TAG_TYPES = ['operation:task', 'operation:project', 'tasks:task'];

/** The collections task cards are read from, the current ones first. */
export const cardParts = ({ main, office }: Mongo): Part[] => [
  { db: main, collection: 'tasks' },
  { db: main, collection: 'taskss' },
  { db: office, collection: 'tasks' },
];

interface ChecklistWithItems {
  checklist: From<z.infer<typeof OldChecklist>>;
  items: From<z.infer<typeof OldChecklistItem>>[];
}

export interface Link {
  /** The conformity's own id and collection, for the report. */
  id: string;
  from: string;
  type: string;
  otherId: string;
}

export interface CardSource {
  boards: Map<string, From<OldBoard>>;
  pipelines: Map<string, From<OldPipeline>>;
  stages: Map<string, From<OldStage>>;
  stageInfo: Map<string, StageInfo>;
  tags: Map<string, From<OldTag>>;
  labels: Map<string, From<OldLabel>>;
  /** Names of old tags and labels by id, which Operation tags are matched by. */
  tagNames: Map<string, string>;
  /** Task id → its checklists, in order, each with its items. */
  checklists: Map<string, ChecklistWithItems[]>;
  /** Task id → its conformities, oldest first. */
  links: Map<string, Link[]>;
  /** Pipelines with complete cards outside a done stage, and with archived open cards. */
  needsDone: Set<string>;
  needsArchived: Set<string>;
  /** Cards whose stage (and first stage) no collection has: they need the importer's team. */
  orphans: number;
}

const loadStructure = async (mongo: Mongo, report: Report) => {
  const { main, office } = mongo;

  const boards = await readUnion(
    [
      { db: main, collection: 'tasks_boards' },
      { db: main, collection: 'boards', filter: TASK },
      { db: office, collection: 'boards', filter: TASK },
    ],
    OldBoard,
    'operation_projects',
    report,
  );

  const pipelines = await readUnion(
    [
      { db: main, collection: 'tasks_pipelines' },
      { db: main, collection: 'pipelines', filter: TASK },
      { db: office, collection: 'pipelines', filter: TASK },
    ],
    OldPipeline,
    'operation_teams',
    report,
  );

  const stages = await readUnion(
    [
      { db: main, collection: 'tasks_stages' },
      { db: main, collection: 'stages', filter: TASK },
      { db: office, collection: 'stages', filter: TASK },
    ],
    OldStage,
    'operation_statuses',
    report,
  );

  return { boards, pipelines, stages };
};

/** Each stage's pipeline, board and status type. */
const placeStages = (
  pipelines: Map<string, From<OldPipeline>>,
  stages: Map<string, From<OldStage>>,
) => {
  const byPipeline = Map.groupBy(
    [...stages.values()].filter((stage) => stage.pipelineId !== null),
    (stage) => stage.pipelineId ?? '',
  );

  const info = new Map<string, StageInfo>();

  for (const [pipelineId, list] of byPipeline) {
    const boardId = pipelines.get(pipelineId)?.boardId ?? null;

    for (const [stageId, type] of stageTypes(list))
      info.set(stageId, { pipelineId, boardId, type });
  }

  return info;
};

const loadTags = async (mongo: Mongo, pipelines: Set<string>, report: Report) => {
  const { main, office } = mongo;

  const tags = await readUnion(
    [{ db: main, collection: 'tags', filter: { type: { $in: OPERATION_TAG_TYPES } } }],
    OldTag,
    'operation_tags',
    report,
  );

  report.note(
    'erxes.tags',
    'operation_tags',
    `only types ${OPERATION_TAG_TYPES.join(', ')}; other types are core's or another plugin's`,
  );

  const shared = { pipelineId: { $in: [...pipelines] } };

  const labels = await readUnion(
    [
      { db: main, collection: 'tasks_pipeline_labels' },
      { db: main, collection: 'pipeline_labels', filter: shared },
      { db: office, collection: 'pipeline_labels', filter: shared },
    ],
    OldLabel,
    'operation_tags',
    report,
  );

  for (const part of ['erxes.pipeline_labels', 'erxes_office.pipeline_labels']) {
    report.note(part, 'operation_tags', "only task pipelines' labels; the rest are Sales'");
  }

  const tagNames = new Map<string, string>();

  for (const [id, doc] of [...tags, ...labels]) if (doc.name) tagNames.set(id, doc.name);

  return { tags, labels, tagNames };
};

const loadChecklists = async (mongo: Mongo, report: Report) => {
  const { main, office } = mongo;
  const filter = { contentType: { $in: TASK_TYPES } };

  const checklists = await readUnion(
    [
      { db: main, collection: 'tasks_checklists', filter },
      { db: main, collection: 'checklists', filter },
      { db: office, collection: 'checklists', filter },
    ],
    OldChecklist,
    'operation_tasks.description',
    report,
  );

  for (const part of ['erxes.tasks_checklists', 'erxes.checklists', 'erxes_office.checklists']) {
    report.note(
      part,
      'operation_tasks.description',
      "only task checklists; deal and ticket ones are Sales' and Frontline's",
    );
  }

  const known = { checklistId: { $in: [...checklists.keys()] } };

  const items = await readUnion(
    [
      { db: main, collection: 'tasks_checklist_items', filter: known },
      { db: main, collection: 'task_checklist_items', filter: known },
      { db: main, collection: 'checklist_items', filter: known },
      { db: office, collection: 'checklist_items', filter: known },
    ],
    OldChecklistItem,
    'operation_tasks.description',
    report,
  );

  for (const part of [
    'erxes.tasks_checklist_items',
    'erxes.task_checklist_items',
    'erxes.checklist_items',
    'erxes_office.checklist_items',
  ]) {
    report.note(
      part,
      'operation_tasks.description',
      "only items of task checklists; the rest are Sales' and Frontline's",
    );
  }

  const itemsOf = Map.groupBy(items.values(), (item) => item.checklistId ?? '');
  const byTask = new Map<string, ChecklistWithItems[]>();

  const ordered = [...checklists.values()].toSorted(
    (a, b) => (a.createdDate?.getTime() ?? 0) - (b.createdDate?.getTime() ?? 0),
  );

  for (const checklist of ordered) {
    if (!checklist.contentTypeId) continue;

    const list = (itemsOf.get(checklist.id) ?? []).toSorted(
      (a, b) => (a.order ?? 0) - (b.order ?? 0),
    );

    const forTask = byTask.get(checklist.contentTypeId) ?? [];

    forTask.push({ checklist, items: list });
    byTask.set(checklist.contentTypeId, forTask);
  }

  return byTask;
};

/** Conformities that touch a task: the task is on either side. */
const loadLinks = async (mongo: Mongo, report: Report) => {
  const parts: { db: Db; filter: Filter<Document>; taskSide: 'main' | 'rel' }[] = [
    { db: mongo.main, filter: { mainType: 'task' }, taskSide: 'main' },
    { db: mongo.main, filter: { relType: 'task' }, taskSide: 'rel' },
    { db: mongo.office, filter: { mainType: 'task' }, taskSide: 'main' },
    { db: mongo.office, filter: { relType: 'task' }, taskSide: 'rel' },
    {
      db: mongo.office,
      filter: { mainType: 'contacts:customer', relType: 'cards:task' },
      taskSide: 'rel',
    },
  ];

  const links = new Map<string, Link[]>();
  const pairs = new Set<string>();

  for (const { db, filter, taskSide } of parts) {
    const name = `${db.databaseName}.conformities`;

    report.note(
      name,
      'operation_tasks',
      "only rows that link a task; customer↔company pairs are core's",
    );

    for await (const raw of db.collection('conformities').find(filter).sort({ _id: 1 })) {
      report.seen(name, 'operation_tasks');

      const parsed = OldConformity.safeParse(raw);

      if (!parsed.success) {
        report.skip(name, idOf(raw), unreadable(parsed.error));
        continue;
      }

      const doc = parsed.data;
      const taskId = taskSide === 'main' ? doc.mainTypeId : doc.relTypeId;
      const otherId = taskSide === 'main' ? doc.relTypeId : doc.mainTypeId;

      const type =
        (taskSide === 'main' ? doc.relType : doc.mainType)?.replace(/^contacts:/, '') ?? '';

      if (!taskId || !otherId) {
        report.skip(name, doc.id, 'no task or no linked record');
        continue;
      }

      const pair = `${taskId}/${type}/${otherId}`;

      if (pairs.has(pair)) {
        report.skip(name, doc.id, 'the same link is listed twice');
        continue;
      }

      pairs.add(pair);

      const list = links.get(taskId) ?? [];

      list.push({ id: doc.id, from: name, type, otherId });
      links.set(taskId, list);
    }
  }

  return links;
};

/** Pipelines whose cards need the done or the archived status the importer adds. */
const loadNeeds = async (mongo: Mongo, stageInfo: Map<string, StageInfo>) => {
  const needsDone = new Set<string>();
  const needsArchived = new Set<string>();
  let orphans = 0;

  for (const part of cardParts(mongo)) {
    const groups = part.db.collection(part.collection).aggregate<{
      _id: { stage?: string | null; initial?: string | null };
      cards: number;
      complete: number;
      archived: number;
    }>([
      {
        $group: {
          _id: { stage: '$stageId', initial: '$initialStageId' },
          cards: { $sum: 1 },
          complete: { $sum: { $cond: [{ $eq: ['$isComplete', true] }, 1, 0] } },
          archived: {
            $sum: {
              $cond: [
                { $and: [{ $eq: ['$status', 'archived'] }, { $ne: ['$isComplete', true] }] },
                1,
                0,
              ],
            },
          },
        },
      },
    ]);

    for await (const { _id: ids, cards, complete, archived } of groups) {
      const own = ids.stage ? stageInfo.get(ids.stage) : undefined;
      const stage = own ?? (ids.initial ? stageInfo.get(ids.initial) : undefined);

      if (!stage) {
        orphans += cards;
        continue;
      }

      if (complete > 0 && stage.type !== STATUS_TYPES.completed) needsDone.add(stage.pipelineId);

      if (archived > 0) needsArchived.add(stage.pipelineId);
    }
  }

  return { needsDone, needsArchived, orphans };
};

export const loadCardSource = async (mongo: Mongo, report: Report): Promise<CardSource> => {
  const { boards, pipelines, stages } = await loadStructure(mongo, report);
  const stageInfo = placeStages(pipelines, stages);
  const { tags, labels, tagNames } = await loadTags(mongo, new Set(pipelines.keys()), report);
  const checklists = await loadChecklists(mongo, report);
  const links = await loadLinks(mongo, report);
  const { needsDone, needsArchived, orphans } = await loadNeeds(mongo, stageInfo);

  return {
    boards,
    pipelines,
    stages,
    stageInfo,
    tags,
    labels,
    tagNames,
    checklists,
    links,
    needsDone,
    needsArchived,
    orphans,
  };
};
