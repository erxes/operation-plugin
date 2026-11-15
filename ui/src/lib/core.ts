import type { coreContract } from '@erxes/core-contract';
import { coreRoutes } from '@erxes/core-contract/routes';
import { CORE_API_PREFIX } from '@erxes/core-contract/values';
import { createORPCClient } from '@orpc/client';
import type { ContractRouterClient } from '@orpc/contract';
import { OpenAPILink } from '@orpc/openapi-client/fetch';
import { createTanstackQueryUtils } from '@orpc/tanstack-query';

export type CoreClient = ContractRouterClient<typeof coreContract>;

// Core's own records: team members, customers and companies. web serves this
// remote, so core's API is on the same origin and the member's session cookie
// goes with each request; core checks the member's permissions. The routes
// carry no schemas, so the client loads no table and no drizzle.
export const core = createTanstackQueryUtils(
  createORPCClient<CoreClient>(
    new OpenAPILink(coreRoutes, { url: () => `${window.location.origin}${CORE_API_PREFIX}` }),
  ),
);
