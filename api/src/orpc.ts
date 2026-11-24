import { readsByPost } from '@erxes/core-contract/common';
import type { PluginMember } from '@erxes/plugin-sdk';
import { checksPermission } from '@erxes/plugin-sdk/openapi';
import { ORPCError, os } from '@orpc/server';
import { withOrg } from '#/db/client.ts';

/** server.ts has verified the session token: `context.member` is the signed-in member. */
const base = os.$context<{ member: PluginMember }>();

/** The API document names `action` on each route, so the assistant offers it only to who holds it. */
const allowed = (action: string) =>
  checksPermission(
    base.middleware(({ context: { member }, next }) => {
      if (!member.can(action)) {
        throw new ORPCError('FORBIDDEN', { message: `You need the ${action} permission` });
      }

      return next();
    }),
    [action],
  );

/** Marks the route a read in the API document, so agents and MCP clients run it without asking. */
const read = base.route({ spec: readsByPost });

const changing = base.middleware(({ context: { member }, next }) => {
  if (!member.canChange()) {
    throw new ORPCError('FORBIDDEN', { message: 'Read-only: this plugin left your plan' });
  }

  return next();
});

const inOrg = base.middleware(({ context: { member }, next }) =>
  withOrg(member.orgId, async (tx) => next({ context: { tx } })),
);

/** A read: the member holds `action`; `context.tx` is their organisation's transaction. */
export const reads = (action: string) => read.use(allowed(action)).use(inOrg);

/** A change: like `reads`, and refused while the organisation is read-only. */
export const writes = (action: string) => base.use(allowed(action)).use(changing).use(inOrg);

/**
 * A change that calls core: like `writes`, without the transaction. The handler reads in one
 * `withOrg`, calls core after it, and writes in another, so a slow core holds no row locks.
 */
export const writesThroughCore = (action: string) => base.use(allowed(action)).use(changing);

/**
 * A read that calls out (GitHub): like `reads`, without the transaction, so a slow call holds
 * no connection. The handler reads in its own `withOrg`.
 */
export const readsOutside = (action: string) => read.use(allowed(action));

/** Services throw these; oRPC turns them into the right status. */
export const notFound = (what: string) =>
  new ORPCError('NOT_FOUND', { message: `No such ${what}` });

/** The row a write returned; none means it was gone. */
export const found = <T>(row: T | undefined, what: string): T => {
  if (row === undefined) throw notFound(what);

  return row;
};

export const refused = (message: string) => new ORPCError('BAD_REQUEST', { message });

export const conflict = (message: string) => new ORPCError('CONFLICT', { message });
