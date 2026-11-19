import {
  type projects,
  STATUS_TYPES,
  type statuses,
  type tasks,
  type teams,
} from '../api/src/db/schema.ts';
import { type Context, type Converted, one, statusColor, tagIdsOf } from './convert.ts';
import { type Attachment, type Checklist, cardDescription } from './description.ts';
import type { OldBoard, OldCard, OldPipeline, OldStage } from './documents.ts';

// erxes 1.x/2.x task cards → Operation. A pipeline becomes a team and its stages that team's
// statuses, so a card keeps its column; a board becomes a project over its pipelines' teams,
// so the cards of one board stay together. Ids stay the same throughout.

/** Status names the importer adds, in the organisation's language (as Operation's own labels). */
const ADDED_STATUSES = {
  todo: { name: 'Хийх', type: STATUS_TYPES.unstarted },
  done: { name: 'Дууссан', type: STATUS_TYPES.completed },
  archived: { name: 'Архивласан', type: STATUS_TYPES.cancelled },
} as const;

type AddedStatus = keyof typeof ADDED_STATUSES;

/** Ids for the statuses the importer adds to a team; Mongo ids never contain `/`. */
const addedStatusId = (teamId: string, kind: AddedStatus) => `${teamId}/${kind}`;
export const doneStatusId = (teamId: string) => addedStatusId(teamId, 'done');
export const archivedStatusId = (teamId: string) => addedStatusId(teamId, 'archived');

/** The team the importer adds for cards whose stage and pipeline no collection has any more. */
export const ORPHAN_TEAM_ID = 'officenext/cards-without-pipeline';

const BACKLOG = /backlog|хойшлогдсон/i;

/**
 * The status type of each stage of one pipeline. A stage's win probability says it is done
 * (`Won`, `Done`) or lost (`Lost`); a stage named backlog is the backlog; the first other stage
 * is "to do" and the rest are in progress.
 */
export const stageTypes = (stages: Pick<OldStage, 'id' | 'name' | 'probability' | 'order'>[]) => {
  const ordered = stages.toSorted(
    (a, b) => (a.order ?? 0) - (b.order ?? 0) || a.id.localeCompare(b.id),
  );

  const types = new Map<string, number>();
  let first = true;

  for (const stage of ordered) {
    if (stage.probability === 'Won' || stage.probability === 'Done') {
      types.set(stage.id, STATUS_TYPES.completed);
    } else if (stage.probability === 'Lost') {
      types.set(stage.id, STATUS_TYPES.cancelled);
    } else if (stage.name && BACKLOG.test(stage.name)) {
      types.set(stage.id, STATUS_TYPES.backlog);
    } else {
      types.set(stage.id, first ? STATUS_TYPES.unstarted : STATUS_TYPES.started);
      first = false;
    }
  }

  return types;
};

export const convertPipeline = (
  doc: OldPipeline,
  ctx: Context,
): Converted<typeof teams.$inferInsert> => {
  if (!doc.name) return { skip: 'no name' };

  return {
    row: {
      id: doc.id,
      orgId: ctx.orgId,
      name: doc.name,
      createdAt: doc.createdAt ?? undefined,
      updatedAt: doc.createdAt ?? undefined,
    },
    dropped: doc.status === 'archived' ? ['status archived: teams are not archived'] : [],
  };
};

export const convertStage = (
  doc: OldStage,
  type: number,
  ctx: Context,
): Converted<typeof statuses.$inferInsert> => {
  if (!doc.pipelineId || !ctx.target.teams.has(doc.pipelineId)) {
    return { skip: 'pipeline not found' };
  }

  return {
    row: {
      id: doc.id,
      orgId: ctx.orgId,
      teamId: doc.pipelineId,
      name: doc.name ?? 'Stage',
      color: statusColor(null, type),
      type,
      order: Math.round(doc.order ?? 0),
      createdAt: doc.createdAt ?? undefined,
      updatedAt: doc.createdAt ?? undefined,
    },
    dropped: doc.status === 'archived' ? ['status archived: statuses are not archived'] : [],
  };
};

/** A status the importer adds to a team: to do, done, or archived cards. */
export const addedStatus = (
  teamId: string,
  kind: AddedStatus,
  order: number,
  ctx: Context,
): typeof statuses.$inferInsert => {
  const { name, type } = ADDED_STATUSES[kind];

  return {
    id: addedStatusId(teamId, kind),
    orgId: ctx.orgId,
    teamId,
    name,
    color: statusColor(null, type),
    type,
    order,
  };
};

/** The team for cards whose pipeline is gone, named in the organisation's language. */
export const orphanTeam = (ctx: Context): typeof teams.$inferInsert => ({
  id: ORPHAN_TEAM_ID,
  orgId: ctx.orgId,
  name: 'Pipeline нь устсан картууд',
  description: 'Хуучин erxes-ээс шилжүүлсэн, pipeline нь устсан картууд',
});

export const convertBoard = (
  doc: OldBoard,
  teamIds: string[],
  ctx: Context,
): Converted<typeof projects.$inferInsert> => {
  if (!doc.name) return { skip: 'no name' };

  if (teamIds.length === 0) return { skip: 'none of its pipelines was copied' };

  return {
    row: {
      id: doc.id,
      orgId: ctx.orgId,
      name: doc.name,
      status: STATUS_TYPES.started,
      teamIds,
      createdBy: one(ctx, 'user', doc.userId),
      createdAt: doc.createdAt ?? undefined,
      updatedAt: doc.createdAt ?? undefined,
    },
    dropped: [],
  };
};

/** Old card priority names → 1 urgent, 2 high, 3 medium, 4 low. */
/** The name of a card that had neither a name nor a number. */
const UNNAMED = 'Нэргүй';

const PRIORITIES = new Map([
  ['Critical', 1],
  ['High', 2],
  ['Medium', 3],
  ['Normal', 3],
  ['Low', 4],
]);

/** Where a card goes: its stage's status, or the team's done or archived status. */
export interface Placement {
  teamId: string;
  statusId: string;
  statusType: number;
  projectId: string | null;
  /** How the card was placed when not by its own stage. */
  note: string | null;
}

/** A stage as cards are placed by it: its pipeline (the team) and its status type. */
export interface StageInfo {
  pipelineId: string;
  /** The pipeline's board: its project. */
  boardId: string | null;
  type: number;
}

/**
 * The status a card goes to. A completed card in a stage that isn't done goes to its team's
 * done status (`doneOf`), and an archived card that isn't complete goes to the team's archived
 * status: Operation has no archive, and the old board hid those cards.
 */
export const placeCard = (
  card: Pick<OldCard, 'stageId' | 'initialStageId' | 'isComplete' | 'status'>,
  stages: Map<string, StageInfo>,
  doneOf: Map<string, string>,
  ctx: Context,
): Placement | { skip: string } => {
  const own = card.stageId ? stages.get(card.stageId) : undefined;
  const initial = card.initialStageId ? stages.get(card.initialStageId) : undefined;
  const stage = own ?? initial;
  const stageId = own ? card.stageId : card.initialStageId;

  if (!stage || !stageId) return placeOrphan(card, ctx);

  const { pipelineId, boardId } = stage;

  if (!ctx.target.teams.has(pipelineId)) return { skip: 'pipeline not copied' };

  let statusId = stageId;

  if (card.isComplete && stage.type !== STATUS_TYPES.completed) {
    statusId = doneOf.get(pipelineId) ?? doneStatusId(pipelineId);
  } else if (!card.isComplete && card.status === 'archived') {
    statusId = archivedStatusId(pipelineId);
  }

  const status = ctx.target.statuses.get(statusId);

  if (!status) return { skip: 'status not copied' };

  const projectId = boardId && ctx.target.projects.has(boardId) ? boardId : null;

  const note = own ? null : 'stageId: stage not found, placed by the stage it started in';

  return { teamId: pipelineId, statusId, statusType: status.type, projectId, note };
};

/** A card whose stage and pipeline are gone: the importer's team for them. */
const placeOrphan = (
  card: Pick<OldCard, 'isComplete' | 'status'>,
  ctx: Context,
): Placement | { skip: string } => {
  const kind = card.isComplete ? 'done' : card.status === 'archived' ? 'archived' : 'todo';
  const statusId = addedStatusId(ORPHAN_TEAM_ID, kind);
  const status = ctx.target.statuses.get(statusId);

  if (!status) return { skip: 'stage not found' };

  return {
    teamId: ORPHAN_TEAM_ID,
    statusId,
    statusType: status.type,
    projectId: null,
    note: 'stageId: stage and pipeline not found, placed in the team for cards without a pipeline',
  };
};

export interface CardExtras {
  checklists: Checklist[];
  /** Customers and companies from the card's own fields and its conformities, oldest first. */
  customerIds: string[];
  companyIds: string[];
}

/** The number at the end of an old card number (`2024_0123` → 123). */
export const cardNumber = (number: string | null) => {
  const digits = number ? /(\d+)\s*$/.exec(number)?.[1] : undefined;

  return digits ? Number(digits) : null;
};

/** Custom field values by field id, as the task's `propertiesData` keeps them. */
const propertiesOf = (fields: OldCard['customFieldsData'], ctx: Context, dropped: string[]) => {
  const values: Record<string, string | number | boolean | string[]> = {};

  for (const { field, value } of fields ?? []) {
    if (!field) continue;

    const id = ctx.idOf('field', field);

    if (typeof value === 'string') {
      if (value.trim()) values[id] = value.trim();
    } else if (typeof value === 'number' || typeof value === 'boolean') {
      values[id] = value;
    } else if (value instanceof Date) {
      values[id] = value.toISOString();
    } else if (Array.isArray(value) && value.every((item) => typeof item === 'string')) {
      if (value.length > 0) values[id] = value;
    } else if (value !== null && value !== undefined) {
      dropped.push('customFieldsData: a value that is not text, a number, yes/no or a list');
    }
  }

  return values;
};

const attachmentsOf = (card: OldCard): Attachment[] =>
  (card.attachments ?? []).flatMap(({ url, name }) => (url ? [{ url, name }] : []));

/** Old fields with data that Operation tasks have no place for. */
const unplaced = (card: OldCard) =>
  [
    card.assignedUserIds.length > 1 &&
      'assignedUserIds: a task has one assignee, the first is kept',
    card.watchedUserIds.length > 0 && 'watchedUserIds: tasks have no watchers',
    card.sourceConversationIds.length > 0 &&
      'sourceConversationIds: tasks have no conversation link',
    card.branchIds.length > 0 && 'branchIds: tasks have no branches',
    card.departmentIds.length > 0 && 'departmentIds: tasks have no departments',
    card.scopeBrandIds.length > 0 && 'scopeBrandIds: tasks have no brands',
    card.parentId && 'parentId: tasks have no sub-tasks',
    card.timeTrack !== undefined &&
      card.timeTrack !== null &&
      'timeTrack: tasks have no time tracking',
    card.reminderMinute && 'reminderMinute: tasks have no reminders',
  ].filter((note) => typeof note === 'string');

export const convertCard = (
  card: OldCard,
  place: Placement,
  extras: CardExtras,
  ctx: Context,
): Converted<typeof tasks.$inferInsert> => {
  const dropped = [...unplaced(card), ...(place.note ? [place.note] : [])];

  // Old erxes saved cards without a name; they keep their content under their old number.
  if (!card.name) dropped.push('name: missing, named by its number');

  const wanted = cardNumber(card.number);
  const number = ctx.target.taskNumbers.claim(place.teamId, wanted);

  if (wanted !== null && number !== wanted) {
    dropped.push('number: taken in the pipeline, renumbered');
  }

  const priority = card.priority ? PRIORITIES.get(card.priority) : 0;

  if (priority === undefined) dropped.push('priority: not Critical, High, Medium, Normal or Low');

  if (extras.customerIds.length > 1)
    dropped.push('customers: a task has one customer, the first is kept');

  if (extras.companyIds.length > 1)
    dropped.push('companies: a task has one company, the first is kept');

  const createdAt = card.createdAt ?? card.modifiedAt ?? card.stageChangedDate ?? undefined;

  return {
    row: {
      id: card.id,
      orgId: ctx.orgId,
      teamId: place.teamId,
      number,
      name: card.name ?? card.number ?? UNNAMED,
      description: cardDescription(card.description, extras.checklists, attachmentsOf(card)),
      statusId: place.statusId,
      statusType: place.statusType,
      statusChangedAt: card.stageChangedDate,
      priority: priority ?? 0,
      assigneeId: one(ctx, 'user', card.assignedUserIds[0] ?? null),
      createdBy: one(ctx, 'user', card.userId),
      tagIds: tagIdsOf(ctx, [...card.tagIds, ...card.labelIds], dropped),
      customerId: one(ctx, 'customer', extras.customerIds[0] ?? null),
      companyId: one(ctx, 'company', extras.companyIds[0] ?? null),
      startDate: card.startDate,
      targetDate: card.closeDate,
      projectId: place.projectId,
      propertiesData: propertiesOf(card.customFieldsData, ctx, dropped),
      createdAt,
      updatedAt: card.modifiedAt ?? createdAt,
    },
    dropped,
  };
};
