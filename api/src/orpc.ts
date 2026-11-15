import type { PluginMember } from '@erxes/plugin-sdk';
import { ORPCError, os } from '@orpc/server';
import { withOrg } from '#/db/client.ts';
import type { Account } from '#/modules/workspace/account.ts';
import type { CoreCaller } from '#/standalone/installed.ts';

/**
 * server.ts has verified the session token: `context.member` is the
 * signed-in member, `context.core` core called as this plugin. Standalone
 * Operation adds the `account` they signed in with.
 */
const base = os.$context<{ member: PluginMember; core: CoreCaller; account?: Account }>();

const allowed = (action: string) =>
  base.middleware(({ context: { member }, next }) => {
    if (!member.can(action)) {
      throw new ORPCError('FORBIDDEN', { message: `You need the ${action} permission` });
    }

    return next();
  });

const inOrg = (change: boolean) =>
  base.middleware(({ context: { member }, next }) => {
    if (change && !member.canChange()) {
      throw new ORPCError('FORBIDDEN', { message: 'Read-only: this plugin left your plan' });
    }

    return withOrg(member.orgId, async (tx) => next({ context: { tx } }));
  });

/** A read: the member holds `action`; `context.tx` is their organisation's transaction. */
export const reads = (action: string) => base.use(allowed(action)).use(inOrg(false));

/** A change: like `reads`, and refused while the organisation is read-only. */
export const writes = (action: string) => base.use(allowed(action)).use(inOrg(true));

/**
 * A read from core (`context.core`): the member holds `action`. No
 * transaction, so no connection is held while core answers.
 */
export const asksCore = (action: string) => base.use(allowed(action));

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
