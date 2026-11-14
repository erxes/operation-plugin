import type { coreContract } from '@erxes/core-contract';
import { coreRoutes } from '@erxes/core-contract/routes';
import { CORE_API_PREFIX } from '@erxes/core-contract/values';
import { createORPCClient } from '@orpc/client';
import type { ContractRouterClient } from '@orpc/contract';
import { OpenAPILink } from '@orpc/openapi-client/fetch';
import { createTanstackQueryUtils } from '@orpc/tanstack-query';
import { keepPreviousData, useQuery } from '@tanstack/react-query';

// Team members live in core. web serves this remote, so core's API is on the
// same origin and the member's session cookie goes with each request. The
// routes carry no schemas, so the client loads no table and no drizzle.
const core = createTanstackQueryUtils(
  createORPCClient<ContractRouterClient<typeof coreContract>>(
    new OpenAPILink(coreRoutes, { url: () => `${window.location.origin}${CORE_API_PREFIX}` }),
  ),
);

export type Member = Awaited<
  ReturnType<ContractRouterClient<typeof coreContract>['users']['list']>
>['data'][number];

export const memberName = (member: Member | undefined) =>
  member?.fullName?.trim() || member?.email || '';

/** The members with these ids, by id. Ids core doesn't know are left out. */
export const useMembers = (ids: (string | null | undefined)[]) => {
  const wanted = [...new Set(ids.filter((id): id is string => Boolean(id)))].toSorted();

  const { data } = useQuery({
    ...core.users.list.queryOptions({ input: { ids: wanted.join(','), limit: 100 } }),
    enabled: wanted.length > 0,
    staleTime: 5 * 60_000,
  });

  return new Map((data?.data ?? []).map((member) => [member.id, member]));
};

export const useMember = (id: string | null | undefined) => useMembers([id]).get(id ?? '');

/** Active members matching `search`, for pickers. */
export const useMemberSearch = (search: string) =>
  useQuery({
    ...core.users.list.queryOptions({
      input: { isActive: true, limit: 30, ...(search ? { search } : {}) },
    }),
    select: (page) => page.data,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  });
