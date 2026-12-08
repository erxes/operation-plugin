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
 * field `createRequired` names is refused on a create that leaves it empty. The vault and the
 * names of members, customers and companies are in-process too (`vault`, `people`).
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

/** Core's vault: each organisation's secrets by id. Tests read it to see what was kept. */
export const vault = new Map<string, { orgId: string; value: string }>();

let secrets = 0;

const vaultOf = (orgId: string) => {
  const held = async (id: string) => {
    const secret = vault.get(id);

    if (secret?.orgId !== orgId) {
      const { ORPCError } = await import('@orpc/server');

      throw new ORPCError('NOT_FOUND', { message: 'No such secret' });
    }

    return secret;
  };

  return {
    save: async ({ value }: { value: string }) => {
      secrets += 1;

      const id = `secret-${secrets}`;

      vault.set(id, { orgId, value });

      return { id };
    },
    read: async ({ id }: { id: string }) => ({ value: (await held(id)).value }),
    replace: async ({ id, value }: { id: string; value: string }) => {
      await held(id);
      vault.set(id, { orgId, value });

      return { id };
    },
    remove: async ({ id }: { id: string }) => {
      await held(id);
      vault.delete(id);

      return { ok: true as const };
    },
  };
};

/** The members, customers and companies core knows, by id: what Discord cards name. */
export const people = {
  members: new Map<string, string>(),
  customers: new Map<string, { firstName: string; lastName: string }>(),
  companies: new Map<string, string>(),
};

const missing = async () => {
  const { ORPCError } = await import('@orpc/server');

  return new ORPCError('NOT_FOUND', { message: 'Not found' });
};

const directory = {
  users: {
    list: async ({ ids = '' }: { ids?: string }) => ({
      data: ids.split(',').flatMap((id) => {
        const fullName = people.members.get(id);

        return fullName ? [{ id, fullName, username: null, email: null }] : [];
      }),
      pageInfo: { hasNextPage: false, hasPreviousPage: false },
    }),
  },
  customers: {
    get: async ({ id }: { id: string }) => {
      const customer = people.customers.get(id);

      if (!customer) throw await missing();

      return { id, ...customer };
    },
  },
  companies: {
    get: async ({ id }: { id: string }) => {
      const primaryName = people.companies.get(id);

      if (!primaryName) throw await missing();

      return { id, primaryName };
    },
  },
};

vi.mock('#/core.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof CoreModule>();

  return {
    ...actual,
    core: {
      ...actual.core,
      forOrg: (orgId: string) => ({ dataValues: { check }, secrets: vaultOf(orgId), ...directory }),
    },
  };
});
