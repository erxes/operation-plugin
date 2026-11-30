import type { AppliesTo, PluginRecordType } from '@erxes/core-contract';
import { passCoreError } from '@erxes/plugin-sdk';
import { z } from 'zod';
import { type Tx, withOrg } from '#/db/client.ts';
import { Id } from '#/modules/shared.ts';

// A task's or project's Data Extensions fields. Core keeps the fields (Settings › Data model,
// under Operation) and draws the record's Fields tab; the record keeps the values in
// `propertiesData`, by field id, and core checks each patch (`dataValues.check`) before it's
// saved. Core reads the values from the record's view (`drizzle/0012_record_fields.sql`).

/** A record's values by field id. */
export const FieldValues = z.record(Id, z.json());

type Values = z.infer<typeof FieldValues>;

/** A patch of values by field id; `null` clears one. */
export const FieldValuesPatch = z.record(Id, z.json().nullable());

type Patch = z.infer<typeof FieldValuesPatch>;

export const PropertiesPatch = z.object({ id: Id, patch: FieldValuesPatch });

/** The stored values by field id; anything else in `propertiesData` is left out. */
export const valuesOf = (data: Record<string, unknown>): Values =>
  Object.fromEntries(
    Object.entries(data).flatMap(([field, value]) => {
      const parsed = z.json().safeParse(value);

      return Id.safeParse(field).success && parsed.success && parsed.data !== null
        ? [[field, parsed.data]]
        : [];
    }),
  );

/** Core's `dataValues.check` for the organisation: the values to save after the patch. */
export type CheckProperties = (input: {
  recordType: PluginRecordType;
  current: Values;
  patch: Patch;
  userId?: string;
  appliesTo: AppliesTo;
  create?: boolean;
}) => Promise<{ values: Values }>;

/**
 * Has core check the field values a create form sends: `create` applies each field's rules as
 * the form shows them, so a required one needs a value and core fills the rest's defaults.
 * Core refusing a field that isn't the type's or a value that doesn't fit reaches the caller
 * as core answered it; core out of reach is 503.
 */
export const checkNewProperties = async (
  { userId }: { orgId: string; userId?: string },
  {
    recordType,
    patch,
    appliesTo,
    check,
  }: {
    recordType: PluginRecordType;
    patch: Patch;
    appliesTo: AppliesTo;
    check: CheckProperties;
  },
) =>
  (
    await check({ recordType, current: {}, patch, appliesTo, create: true, userId }).catch(
      passCoreError('properties'),
    )
  ).values;

/**
 * Has core check `patch` against the record's values, outside any transaction, then saves the
 * patched fields onto the values as they are by then, so a save beside it keeps its fields.
 * `appliesTo` tells core the record's team and project, so it skips fields of a group limited
 * to others (`ui/src/lib/propertyLimits.ts` lists the limits); `userId` lets core check the
 * member's role may change them.
 */
export const patchProperties = async (
  { orgId, userId }: { orgId: string; userId: string },
  {
    recordType,
    patch,
    check,
  }: {
    recordType: PluginRecordType;
    patch: Patch;
    check: CheckProperties;
  },
  record: {
    read: (tx: Tx) => Promise<{ data: Record<string, unknown>; appliesTo: AppliesTo }>;
    save: (tx: Tx, values: Record<string, unknown>) => Promise<Record<string, unknown>>;
  },
) => {
  const { current, appliesTo } = await withOrg(orgId, async (tx) => {
    const { data, appliesTo: of } = await record.read(tx);

    return { current: valuesOf(data), appliesTo: of };
  });

  // Core refusing a field that isn't the type's or a value that doesn't fit reaches the caller
  // as core answered it (400 INVALID_INPUT, an issue per field); core out of reach is 503.
  const { values } = await check({ recordType, current, patch, userId, appliesTo }).catch(
    passCoreError('properties'),
  );

  return withOrg(orgId, async (tx) => {
    const { data: latest } = await record.read(tx);
    const kept = Object.entries(latest).filter(([field]) => !(field in patch));
    const patched = Object.entries(values).filter(([field]) => field in patch);

    return valuesOf(await record.save(tx, Object.fromEntries([...kept, ...patched])));
  });
};
