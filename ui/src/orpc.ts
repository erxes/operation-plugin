import { createORPCClient, ORPCError } from '@orpc/client';
import { RPCLink } from '@orpc/client/fetch';
import { createTanstackQueryUtils } from '@orpc/tanstack-query';
import type { Client } from '@operation/api';
import { pluginFetch } from 'erxes-ui';
import { STANDALONE } from './lib/host.ts';

/** The plugin's name in core. */
export const PLUGIN = 'operation';

const PREFIX = '/rpc';

/**
 * Inside erxes, pluginFetch swaps the placeholder origin for the API address
 * in the manifest and adds this member's 5-minute session token. Standalone
 * Operation calls its own origin, where the browser sends its session cookie.
 */
const link = STANDALONE
  ? new RPCLink({ url: new URL('/api/rpc', window.location.origin) })
  : new RPCLink({
      url: new URL(PREFIX, window.location.origin),
      fetch: async (request) => {
        const { pathname, search } = new URL(request.url);

        return pluginFetch(PLUGIN, `rpc${pathname.slice(PREFIX.length)}${search}`, {
          method: request.method,
          headers: request.headers,
          body: request.method === 'GET' ? undefined : await request.arrayBuffer(),
          signal: request.signal,
        });
      },
    });

/** The API, typed from api/src/router.ts: `await client.items.list({})`. */
const client: Client = createORPCClient(link);

/** TanStack Query options per procedure: `useQuery(orpc.items.list.queryOptions({ input }))`. */
export const orpc = createTanstackQueryUtils(client);

/** The HTTP status of a failed call: 401 signed out, 403 refused, 402 off the plan. */
export const statusOf = (error: unknown) => (error instanceof ORPCError ? error.status : null);
