import type { Template } from '../lib/types.ts';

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
  propertiesData: Record<string, unknown>;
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

const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const dateDefault = (value: unknown, fallback: Date | null) => {
  if (value === null) return null;

  if (!isString(value) && !isNumber(value)) return fallback;
  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? fallback : date;
};

/** The fields a template sets; the draft keeps the rest. */
export const fromTemplate = (defaults: Template['defaults'], draft: Draft): Partial<Draft> => ({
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
  propertiesData: pick(defaults.propertiesData, object, draft.propertiesData),
});
