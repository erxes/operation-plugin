import type { DataExtensionField } from '@erxes/core-contract';

export type Field = DataExtensionField;

/** How the record forms draw each type of core's Data Extensions fields; they draw no other. */
const KINDS = {
  text: 'text',
  email: 'text',
  phone: 'text',
  url: 'text',
  longText: 'textarea',
  number: 'number',
  percent: 'number',
  rating: 'number',
  date: 'date',
  boolean: 'boolean',
  select: 'select',
  multiSelect: 'multiselect',
  member: 'records',
  relation: 'records',
} as const;

type Kind = (typeof KINDS)[keyof typeof KINDS];

const known = (type: string): type is keyof typeof KINDS => Object.hasOwn(KINDS, type);

export const kindOf = (field: Field): Kind | null => (known(field.type) ? KINDS[field.type] : null);

/** The strings a field value carries; a single value's array, or none. */
export const textsOf = (value: unknown) =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
