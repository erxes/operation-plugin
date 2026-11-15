import type { Client } from '@operation/api';
import { keepPreviousData, queryOptions, useQuery } from '@tanstack/react-query';
import type { MemberQueries, Member as PickerMember } from 'erxes-ui';
import { orpc } from '../orpc.ts';
import { core } from './core.ts';
import { STANDALONE } from './host.ts';

// Team members live in core. Inside erxes the member's own session reads
// them; standalone Operation reads them through its API (`members`), with
// the plugin's token, as core takes no "Sign in with erxes" token.

export type Member = Awaited<ReturnType<Client['members']>>[number];

type Lookup = { ids: string[] } | { search: string };

const coreInput = (lookup: Lookup) =>
  'ids' in lookup
    ? { ids: lookup.ids.join(','), limit: 100 }
    : { isActive: true, limit: 30, ...(lookup.search ? { search: lookup.search } : {}) };

const lookupOf = (lookup: Lookup) =>
  'ids' in lookup ? { ids: lookup.ids } : lookup.search ? { search: lookup.search } : {};

const memberList = (lookup: Lookup) =>
  queryOptions({
    queryKey: STANDALONE
      ? orpc.members.queryKey({ input: lookupOf(lookup) })
      : core.users.list.queryKey({ input: coreInput(lookup) }),
    queryFn: async ({ signal }): Promise<Member[]> =>
      STANDALONE
        ? orpc.members.call(lookupOf(lookup), { signal })
        : (await core.users.list.call(coreInput(lookup), { signal })).data,
  });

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

const pickerList = (ids?: string[]) =>
  queryOptions<{ data: PickerMember[] }>({
    // Its own key: `memberList` caches the bare list under the members key.
    queryKey: ['operation', 'member-picker', ids ?? 'team'],
    queryFn: async ({ signal }) => ({
      data: STANDALONE
        ? await orpc.members.call(ids ? { ids } : {}, { signal })
        : (
            await core.users.list.call(
              ids ? coreInput({ ids }) : { status: 'active', limit: 100 },
              { signal },
            )
          ).data,
    }),
    staleTime: ids ? 5 * 60_000 : 60_000,
  });

/**
 * Where erxes-ui's member pickers read members, such as the filter bar's assignee field: the
 * active team, and others by id.
 */
export const memberQueries: MemberQueries = { team: pickerList(), byIds: (ids) => pickerList(ids) };

/** Active members matching `search`, for pickers. */
export const useMemberSearch = (search: string) =>
  useQuery({
    ...memberList({ search }),
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  });
