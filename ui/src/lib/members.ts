import { orpc as core } from '@erxes/core-contract/client';
import { keepPreviousData, queryOptions, useQuery } from '@tanstack/react-query';

// Team members live in core; the member's own session reads them.

type Lookup = { ids: string[] } | { search: string };

const coreInput = (lookup: Lookup) =>
  'ids' in lookup
    ? { ids: lookup.ids.join(','), limit: 100 }
    : { isActive: true, limit: 30, ...(lookup.search ? { search: lookup.search } : {}) };

const memberList = (lookup: Lookup) =>
  queryOptions({
    ...core.users.list.queryOptions({ input: coreInput(lookup) }),
    select: (page) => page.data,
  });

export type Member = Awaited<ReturnType<typeof core.users.list.call>>['data'][number];

export const memberName = (member: Member | undefined) =>
  member?.fullName?.trim() || member?.email || '';

/** The members with these ids, by id. Ids core doesn't know are left out. */
export const useMembers = (ids: (string | null | undefined)[]) => {
  const wanted = [...new Set(ids.filter((id): id is string => Boolean(id)))].toSorted();

  const { data } = useQuery({
    ...memberList({ ids: wanted }),
    enabled: wanted.length > 0,
    staleTime: 5 * 60_000,
  });

  return new Map((data ?? []).map((member) => [member.id, member]));
};

export const useMember = (id: string | null | undefined) => useMembers([id]).get(id ?? '');

/** Active members matching `search`, for pickers. */
export const useMemberSearch = (search: string) =>
  useQuery({
    ...memberList({ search }),
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  });
