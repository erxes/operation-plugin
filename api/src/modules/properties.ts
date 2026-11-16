import {
  CustomFieldsPatch,
  CustomValue,
  type CustomFields,
  type PluginRecordType,
} from '@erxes/core-contract';
import { z } from 'zod';
import { type Tx, withOrg } from '#/db/client.ts';
import { refused } from '#/orpc.ts';
import { Id } from '#/modules/shared.ts';

// A task's or project's custom fields. Core keeps the fields (Settings › Properties, under
// Operation) and draws the record's Properties tab; the record keeps the values in
// `propertiesData`, by field id, and core checks each patch (`fields.check`) before it's saved.

type Values = z.infer<typeof CustomFields>;

/** A patch of values by field id; `null` clears one. */
export const PropertiesPatch = z.object({ id: Id, patch: CustomFieldsPatch });

/** The stored values core's fields can read; anything else in `propertiesData` is left out. */
export const valuesOf = (data: Record<string, unknown>): Values =>
  Object.fromEntries(
    Object.entries(data).flatMap(([field, value]) => {
      const parsed = CustomValue.safeParse(value);

      return Id.safeParse(field).success && parsed.success ? [[field, parsed.data]] : [];
    }),
  );

/** Core's `fields.check` for the organisation: the values to save after the patch. */
export type CheckProperties = (input: {
  contentType: PluginRecordType;
  current: Values;
  patch: z.infer<typeof CustomFieldsPatch>;
}) => Promise<{ values: Values }>;

/** Core refuses a field that isn't the type's or a value that doesn't fit: 400 with its reason. */
const isRefusal = (error: unknown): error is Error =>
  error instanceof Error && 'status' in error && error.status === 400;

/**
 * Has core check `patch` against the record's values, outside any transaction, then saves the
 * patched fields onto the values as they are by then, so a save beside it keeps its fields.
 */
export const patchProperties = async (
  orgId: string,
  {
    contentType,
    patch,
    check,
  }: {
    contentType: PluginRecordType;
    patch: z.infer<typeof CustomFieldsPatch>;
    check: CheckProperties;
  },
  record: {
    read: (tx: Tx) => Promise<Record<string, unknown>>;
    save: (tx: Tx, values: Record<string, unknown>) => Promise<Record<string, unknown>>;
  },
) => {
  const current = await withOrg(orgId, async (tx) => valuesOf(await record.read(tx)));

  const { values } = await check({ contentType, current, patch }).catch((error: unknown) => {
    throw isRefusal(error) ? refused(error.message) : error;
  });

  return withOrg(orgId, async (tx) => {
    const latest = await record.read(tx);
    const kept = Object.entries(latest).filter(([field]) => !(field in patch));
    const patched = Object.entries(values).filter(([field]) => field in patch);

    return valuesOf(await record.save(tx, Object.fromEntries([...kept, ...patched])));
  });
};
