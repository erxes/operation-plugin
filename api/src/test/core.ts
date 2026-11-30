import { vi } from 'vite-plus/test';
import type * as CoreModule from '#/core.ts';

type Input = {
  recordType: string;
  current: Record<string, unknown>;
  patch: Record<string, unknown>;
  appliesTo: Record<string, string[]>;
  create?: boolean;
  userId?: string;
};

/** What each `dataValues.check` call asked core, oldest first, for a test to read. */
export const coreChecks: Input[] = [];

/** The fields' ids core refuses on create (`create: true`), as a required one left empty is. */
export const createRequired = new Set<string>();

/**
 * `#/core.ts` in tests: everything it exports, with `core.forOrg`'s `dataValues.check` answered
 * in-process as core would (the patch applied, nulls cleared), so tests never reach core. A
 * field `createRequired` names is refused on a create that leaves it empty.
 */
const check = async (input: Input) => {
  coreChecks.push(input);

  const values = Object.fromEntries(
    Object.entries({ ...input.current, ...input.patch }).flatMap(([field, value]) =>
      value === null ? [] : [[field, value]],
    ),
  );

  const missing = [...createRequired].find((field) => input.create && values[field] === undefined);

  if (missing) {
    const { ORPCError } = await import('@orpc/server');

    throw new ORPCError('BAD_REQUEST', { message: `${missing} is required` });
  }

  return { values };
};

vi.mock('#/core.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof CoreModule>();

  return {
    ...actual,
    core: {
      ...actual.core,
      forOrg: () => ({ dataValues: { check } }),
    },
  };
});
