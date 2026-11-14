import type { Template } from '../lib/types.ts';

/** The template form: what a template fills in on a new task. */
export type TemplateDraft = {
  name: string;
  taskName: string;
  description: string | null;
  statusId: string | null;
  priority: number;
  assigneeId: string | null;
  estimatePoint: number | null;
  tagIds: string[];
  projectId: string | null;
  milestoneId: string | null;
  startDate: Date | null;
  targetDate: Date | null;
};

type Defaults = Template['defaults'];

const text = (value: unknown) => (typeof value === 'string' && value ? value : null);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const count = (value: unknown) => (typeof value === 'number' ? value : null);

const day = (value: unknown) => {
  if (typeof value !== 'string' && typeof value !== 'number') return null;

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? null : date;
};

export const blankDraft: TemplateDraft = {
  name: '',
  taskName: '',
  description: null,
  statusId: null,
  priority: 0,
  assigneeId: null,
  estimatePoint: null,
  tagIds: [],
  projectId: null,
  milestoneId: null,
  startDate: null,
  targetDate: null,
};

/** A saved template as a draft; fields it doesn't set stay blank. */
export const draftOf = (template: Pick<Template, 'name' | 'defaults'>): TemplateDraft => {
  const { defaults } = template;

  return {
    name: template.name,
    taskName: text(defaults.name) ?? '',
    description: text(defaults.description),
    statusId: text(defaults.statusId),
    priority: count(defaults.priority) ?? 0,
    assigneeId: text(defaults.assigneeId),
    estimatePoint: count(defaults.estimatePoint),
    tagIds: Array.isArray(defaults.tagIds)
      ? defaults.tagIds.filter((id): id is string => typeof id === 'string')
      : [],
    projectId: text(defaults.projectId),
    milestoneId: text(defaults.projectId) ? text(defaults.milestoneId) : null,
    startDate: day(defaults.startDate),
    targetDate: day(defaults.targetDate),
  };
};

/** A blank field is left out of the defaults. */
const set = <T>(value: T | null | undefined) =>
  value === null || value === '' ? undefined : value;

/**
 * The draft as defaults: blank fields are left out, so a new task keeps its
 * own. Keys the form doesn't show (customer, company, properties) are kept.
 */
export const defaultsOf = (draft: TemplateDraft, before: Defaults = {}) => ({
  customerId: text(before.customerId) ?? undefined,
  companyId: text(before.companyId) ?? undefined,
  propertiesData: isRecord(before.propertiesData) ? before.propertiesData : undefined,
  name: set(draft.taskName.trim()),
  description: set(draft.description),
  statusId: set(draft.statusId),
  priority: draft.priority,
  assigneeId: set(draft.assigneeId),
  estimatePoint: set(draft.estimatePoint),
  tagIds: draft.tagIds.length ? draft.tagIds : undefined,
  projectId: set(draft.projectId),
  milestoneId: draft.projectId ? set(draft.milestoneId) : undefined,
  startDate: set(draft.startDate),
  targetDate: set(draft.targetDate),
});
