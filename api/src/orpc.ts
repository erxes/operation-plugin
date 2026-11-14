import type { PluginMember } from '@erxes/plugin-sdk';
import { ORPCError, os } from '@orpc/server';
import { withOrg } from '#/db/client.ts';

/** server.ts has verified the session token: `context.member` is the signed-in member. */
const base = os.$context<{ member: PluginMember }>();

const inOrg = (action: string | null) =>
  base.middleware(({ context: { member }, next }) => {
    if (action) {
      if (!member.can(action)) {
        throw new ORPCError('FORBIDDEN', { message: `You need the ${action} permission` });
      }

      if (!member.canChange()) {
        throw new ORPCError('FORBIDDEN', { message: 'Read-only: this plugin left your plan' });
      }
    }

    return withOrg(member.orgId, async (tx) => next({ context: { tx } }));
  });

/**
 * A read: any signed-in member of the organisation. Every old `*Read` action
 * was `always: true`, and core's roles can't grant a plugin action by default,
 * so reads need no permission. `context.tx` is their organisation's transaction.
 */
export const reads = () => base.use(inOrg(null));

/** A change: the member holds `action`, and the organisation isn't read-only. */
export const writes = (action: string) => base.use(inOrg(action));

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
