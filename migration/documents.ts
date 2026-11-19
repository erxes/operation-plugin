import { ObjectId } from 'mongodb';
import { z } from 'zod';

// Lenient readers for the old erxes documents. A field may be missing, null, or of an older type
// (dates as strings, ids as ObjectIds); each reader turns what it finds into one plain shape.
// Unknown fields are dropped here; the converters report the ones that carried data.

/** An id as text: ObjectIds as 24-character hex. */
const MongoId = z.union([z.string(), z.instanceof(ObjectId)]).transform(String);

const OptionalId = z
  .union([z.string(), z.instanceof(ObjectId), z.null()])
  .optional()
  .transform((value) => (value === null || value === undefined ? null : String(value).trim()))
  .transform((value) => value || null);

/** A list of ids: blanks and repeats removed. */
const Ids = z
  .array(z.union([z.string(), z.instanceof(ObjectId), z.null()]))
  .nullish()
  .transform((list) => [
    ...new Set((list ?? []).flatMap((value) => (value ? [String(value).trim()] : []))),
  ])
  .transform((list) => list.filter(Boolean));

/** A date, from a Date, an ISO string or epoch milliseconds; anything unreadable is `null`. */
const When = z
  .union([z.date(), z.string(), z.number(), z.null()])
  .optional()
  .transform((value) => {
    if (value === null || value === undefined || value === '') return null;

    const date = value instanceof Date ? value : new Date(value);

    return Number.isNaN(date.getTime()) ? null : date;
  });

/** Trimmed text; empty becomes `null`. */
const Text = z
  .string()
  .nullish()
  .transform((value) => value?.trim() || null);

const Int = z.number().int().nullish();

const Flag = z.boolean().nullish();

/** The `_id` timestamp of an ObjectId, else `null` (old card ids are random text). */
export const idTime = (id: string) =>
  ObjectId.isValid(id) && id.length === 24 ? ObjectId.createFromHexString(id).getTimestamp() : null;

/** Renames a read document's `_id` to `id`, the name the rows use. */
const withId = <T extends { _id: string }>({ _id: id, ...rest }: T) => ({ ...rest, id });

const base = { createdAt: When, updatedAt: When };

// erxes 3.x Operation

export const OldTeam = z
  .object({
    _id: MongoId,
    ...base,
    name: Text,
    description: Text,
    icon: Text,
    estimateType: Int,
    cycleEnabled: Flag,
    triageEnabled: Flag,
    memberIds: Ids,
  })
  .transform(withId);

export const OldTeamMember = z
  .object({
    _id: MongoId,
    ...base,
    teamId: OptionalId,
    memberId: OptionalId,
    role: Text,
  })
  .transform(withId);

export const OldStatus = z
  .object({
    _id: MongoId,
    ...base,
    teamId: OptionalId,
    name: Text,
    description: Text,
    color: Text,
    type: Int,
    order: z.number().nullish(),
  })
  .transform(withId);

export const OldProject = z
  .object({
    _id: MongoId,
    ...base,
    name: Text,
    description: Text,
    icon: Text,
    status: Int,
    priority: Int,
    teamIds: Ids,
    tagIds: Ids,
    leadId: OptionalId,
    memberIds: Ids,
    customerId: OptionalId,
    companyId: OptionalId,
    startDate: When,
    targetDate: When,
    convertedFromId: OptionalId,
    createdBy: OptionalId,
  })
  .transform(withId);

export const OldMilestone = z
  .object({
    _id: MongoId,
    ...base,
    projectId: OptionalId,
    name: Text,
    description: Text,
    targetDate: When,
    createdBy: OptionalId,
  })
  .transform(withId);

export const OldCycle = z
  .object({
    _id: MongoId,
    ...base,
    teamId: OptionalId,
    number: Int,
    name: Text,
    description: Text,
    startDate: When,
    endDate: When,
    isActive: Flag,
    isCompleted: Flag,
    statistics: z.unknown().optional(),
    unFinishedTasks: Ids,
  })
  .transform(withId);

const github = {
  githubIssueUrl: Text,
  githubRepoName: Text,
  githubIssueNumber: Int,
};

export const OldTask = z
  .object({
    _id: MongoId,
    ...base,
    ...github,
    teamId: OptionalId,
    number: Int,
    name: Text,
    description: Text,
    status: OptionalId,
    statusType: Int,
    statusChangedDate: When,
    priority: Int,
    assigneeId: OptionalId,
    createdBy: OptionalId,
    tagIds: Ids,
    labelIds: Ids,
    segmentIds: Ids,
    customerId: OptionalId,
    companyId: OptionalId,
    startDate: When,
    targetDate: When,
    cycleId: OptionalId,
    projectId: OptionalId,
    milestoneId: OptionalId,
    estimatePoint: Int,
    dataExtensions: z.record(z.string(), z.unknown()).nullish(),
  })
  .transform(withId);

export const OldTriage = z
  .object({
    _id: MongoId,
    ...base,
    ...github,
    teamId: OptionalId,
    number: Int,
    name: Text,
    description: Text,
    type: Text,
    status: Int,
    priority: Int,
    tagIds: Ids,
    customerId: OptionalId,
    companyId: OptionalId,
    createdBy: OptionalId,
  })
  .transform(withId);

export const OldTemplate = z
  .object({
    _id: MongoId,
    ...base,
    teamId: OptionalId,
    name: Text,
    defaults: z.record(z.string(), z.unknown()).nullish(),
    createdBy: OptionalId,
  })
  .transform(withId);

export const OldTag = z
  .object({
    _id: MongoId,
    ...base,
    name: Text,
    type: Text,
    colorCode: Text,
    isGroup: Flag,
  })
  .transform(withId);

// erxes 1.x/2.x task cards

export const OldBoard = z
  .object({ _id: MongoId, ...base, name: Text, userId: OptionalId })
  .transform(withId);

export const OldPipeline = z
  .object({
    _id: MongoId,
    ...base,
    boardId: OptionalId,
    name: Text,
    status: Text,
    memberIds: Ids,
    userId: OptionalId,
  })
  .transform(withId);

export const OldStage = z
  .object({
    _id: MongoId,
    ...base,
    pipelineId: OptionalId,
    name: Text,
    probability: Text,
    status: Text,
    order: z.number().nullish(),
  })
  .transform(withId);

export const OldLabel = z
  .object({ _id: MongoId, ...base, pipelineId: OptionalId, name: Text, colorCode: Text })
  .transform(withId);

export const OldChecklist = z
  .object({
    _id: MongoId,
    contentType: Text,
    contentTypeId: OptionalId,
    title: Text,
    createdDate: When,
  })
  .transform(withId);

export const OldChecklistItem = z
  .object({
    _id: MongoId,
    checklistId: OptionalId,
    content: Text,
    isChecked: Flag,
    order: z.number().nullish(),
  })
  .transform(withId);

const Attachment = z.object({ url: Text, name: Text, type: Text, size: z.number().nullish() });

const CustomField = z.object({ field: OptionalId, value: z.unknown().optional() });

export const OldCard = z
  .object({
    _id: MongoId,
    name: Text,
    description: Text,
    number: Text,
    stageId: OptionalId,
    initialStageId: OptionalId,
    status: Text,
    isComplete: Flag,
    priority: Text,
    userId: OptionalId,
    assignedUserIds: Ids,
    watchedUserIds: Ids,
    labelIds: Ids,
    tagIds: Ids,
    customerIds: Ids,
    companyIds: Ids,
    sourceConversationIds: Ids,
    branchIds: Ids,
    departmentIds: Ids,
    scopeBrandIds: Ids,
    parentId: OptionalId,
    timeTrack: z.unknown().optional(),
    reminderMinute: Int,
    attachments: z.array(Attachment).nullish(),
    customFieldsData: z.array(CustomField).nullish(),
    startDate: When,
    closeDate: When,
    stageChangedDate: When,
    createdAt: When,
    modifiedAt: When,
  })
  .transform(withId);

/** Just the team and number of a task, triage or cycle, to reserve the numbers first. */
export const Numbered = z.object({ teamId: OptionalId, number: Int });

/** Just the stage and number of a card. */
export const NumberedCard = z.object({ stageId: OptionalId, number: Text });

export const OldConformity = z
  .object({
    _id: MongoId,
    mainType: Text,
    mainTypeId: OptionalId,
    relType: Text,
    relTypeId: OptionalId,
  })
  .transform(withId);

export type OldTeam = z.infer<typeof OldTeam>;

export type OldTeamMember = z.infer<typeof OldTeamMember>;

export type OldStatus = z.infer<typeof OldStatus>;

export type OldProject = z.infer<typeof OldProject>;

export type OldMilestone = z.infer<typeof OldMilestone>;

export type OldCycle = z.infer<typeof OldCycle>;

export type OldTask = z.infer<typeof OldTask>;

export type OldTriage = z.infer<typeof OldTriage>;

export type OldTemplate = z.infer<typeof OldTemplate>;

export type OldTag = z.infer<typeof OldTag>;

export type OldBoard = z.infer<typeof OldBoard>;

export type OldPipeline = z.infer<typeof OldPipeline>;

export type OldStage = z.infer<typeof OldStage>;

export type OldLabel = z.infer<typeof OldLabel>;

export type OldChecklist = z.infer<typeof OldChecklist>;

export type OldChecklistItem = z.infer<typeof OldChecklistItem>;

export type OldCard = z.infer<typeof OldCard>;

export type OldConformity = z.infer<typeof OldConformity>;
