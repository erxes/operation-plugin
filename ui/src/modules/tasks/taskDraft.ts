import type { TDataValue } from 'erxes-ui';
import { fromIsoDay } from '~/lib/format.ts';
import type { Template } from '~/lib/types.ts';

export type Draft = {
  teamId: string;
  name: string;
  description: string | null;
  statusId: string | null;
  priority: number;
  assigneeId: string | null;
  projectId: string | null;
  targetDate: Date | null;
  startDate: Date | null;
  milestoneId: string | null;
  cycleId: string | null;
  estimatePoint: number | null;
  tagIds: string[];
  customerId: string | null;
  companyId: string | null;
  /** The task's Data Extensions values by field id, as `tasks.create` takes them. */
  propertiesData: Record<string, TDataValue>;
};

export const blank = (teamId: string, projectId?: string): Draft => ({
  teamId,
  name: '',
  description: null,
  statusId: null,
  priority: 0,
  assigneeId: null,
  projectId: projectId ?? null,
  targetDate: null,
  startDate: null,
  milestoneId: null,
  cycleId: null,
  estimatePoint: null,
  tagIds: [],
  customerId: null,
  companyId: null,
  propertiesData: {},
});

const pick = <T>(value: unknown, is: (value: unknown) => value is T, fallback: T) =>
  is(value) ? value : fallback;

const isString = (value: unknown): value is string => typeof value === 'string';

const isNumber = (value: unknown): value is number => typeof value === 'number';

const nullableString = (value: unknown): value is string | null =>
  value === null || isString(value);

const nullableNumber = (value: unknown): value is number | null =>
  value === null || isNumber(value);

const strings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every(isString);

const dateDefault = (value: unknown, fallback: Date | null) => {
  if (value === null) return null;

  if (!isString(value) && !isNumber(value)) return fallback;
  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? fallback : date;
};

/** The fields a template sets; the draft keeps the rest. */
const fromTemplate = (defaults: Template['defaults'], draft: Draft): Partial<Draft> => ({
  name: pick(defaults.name, isString, draft.name),
  description: pick(defaults.description, nullableString, draft.description),
  priority: pick(defaults.priority, isNumber, draft.priority),
  assigneeId: pick(defaults.assigneeId, nullableString, draft.assigneeId),
  statusId: pick(defaults.statusId, isString, draft.statusId ?? '') || null,
  projectId: pick(defaults.projectId, nullableString, draft.projectId),
  milestoneId: pick(defaults.milestoneId, nullableString, draft.milestoneId),
  estimatePoint: pick(defaults.estimatePoint, nullableNumber, draft.estimatePoint),
  startDate: dateDefault(defaults.startDate, draft.startDate),
  targetDate: dateDefault(defaults.targetDate, draft.targetDate),
  tagIds: pick(defaults.tagIds, strings, draft.tagIds),
  customerId: pick(defaults.customerId, nullableString, draft.customerId),
  companyId: pick(defaults.companyId, nullableString, draft.companyId),
});

/** What an opener fixed: a project's or a contact's Tasks tab, a board column, a timeline's day. */
export type Opener = {
  projectId?: string;
  statusId?: string;
  customerId?: string | null;
  companyId?: string | null;
  milestoneId?: string;
  /** `yyyy-MM-dd` */
  startDate?: string;
  targetDate?: string;
};

/**
 * A template's fields, with what the opener fixed kept, so a task started in a project, for a
 * contact or on a timeline's day stays there. The template's milestone goes with its own project only.
 */
export const applyTemplate = (
  defaults: Template['defaults'],
  draft: Draft,
  opener: Opener,
): Partial<Draft> => {
  const next = fromTemplate(defaults, draft);

  return {
    ...next,
    ...(opener.projectId && {
      projectId: opener.projectId,
      milestoneId: next.projectId === opener.projectId ? next.milestoneId : draft.milestoneId,
    }),
    ...(opener.milestoneId && { milestoneId: opener.milestoneId }),
    ...(opener.startDate && { startDate: fromIsoDay(opener.startDate) }),
    ...(opener.targetDate && { targetDate: fromIsoDay(opener.targetDate) }),
    ...(opener.statusId && { statusId: opener.statusId }),
    ...(opener.customerId && { customerId: opener.customerId }),
    ...(opener.companyId && { companyId: opener.companyId }),
  };
};
