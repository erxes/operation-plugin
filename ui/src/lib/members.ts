import { orpc as core } from '@erxes/core-contract/client';
import { keepPreviousData, queryOptions, useQueries, useQuery } from '@tanstack/react-query';
import { chunks } from './chunks.ts';

// Team members live in core; the member's own session reads them.

type Lookup = { ids: string[] } | { search: string };

/** Most ids core's member list takes at once. */
const IDS_PER_READ = 100;

const coreInput = (lookup: Lookup) =>
  'ids' in lookup
    ? { ids: lookup.ids.join(','), limit: IDS_PER_READ }
    : { isActive: true, limit: 30, ...(lookup.search ? { search: lookup.search } : {}) };

const memberList = (lookup: Lookup) =>
  queryOptions({
    ...core.users.list.queryOptions({ input: coreInput(lookup) }),
    select: (page) => page.data,
  });

export type Member = Awaited<ReturnType<typeof core.users.list.call>>['data'][number];

export const memberName = (member: Member | undefined) =>
  member?.fullName?.trim() || member?.email || '';

/** The members with these ids, by id, read 100 at a time, and whether a read is still on its way. Ids core doesn't know are left out. */
export const useMemberLookup = (ids: (string | null | undefined)[]) => {
  const wanted = [...new Set(ids.filter((id): id is string => Boolean(id)))].toSorted();

  return useQueries({
    queries: chunks(wanted, IDS_PER_READ).map((page) => ({
      ...memberList({ ids: page }),
      staleTime: 5 * 60_000,
    })),
    combine: (reads) => ({
      byId: new Map(reads.flatMap((read) => read.data ?? []).map((member) => [member.id, member])),
      loading: reads.some((read) => read.isPending),
    }),
  });
};

export const useMembers = (ids: (string | null | undefined)[]) => useMemberLookup(ids).byId;

/** The members with `meId` moved to the top: most picks are your own. */
export const meFirst = <T extends { id: string }>(items: T[], meId: string | null | undefined) => {
  const me = items.find((item) => item.id === meId);

  return me ? [me, ...items.filter((item) => item !== me)] : items;
};

export const useMember = (id: string | null | undefined) => useMembers([id]).get(id ?? '');

/** Active members matching `search`, for pickers. */
export const useMemberSearch = (search: string) =>
  useQuery({
    ...memberList({ search }),
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  });
