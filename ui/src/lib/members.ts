import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { z } from 'zod';

// Team members live in core. core-ui serves this remote, so its API is on the
// same origin and the member's session cookie goes with the request.

const Member = z.object({
  id: z.string(),
  email: z.string(),
  fullName: z.string().nullish(),
  avatarUrl: z.string().nullish(),
});

export type Member = z.infer<typeof Member>;

const Page = z.object({ data: z.array(Member) });

const fetchMembers = async (params: Record<string, string>, signal: AbortSignal) => {
  // Core's API, not the plugin's: orpc.ts only reaches the plugin.
  // oxlint-disable-next-line no-restricted-globals
  const response = await fetch(`/core/v1/users?${new URLSearchParams(params).toString()}`, {
    credentials: 'same-origin',
    signal,
  });

  if (!response.ok) throw new Error(`Team members did not load (${response.status})`);

  return Page.parse(await response.json()).data;
};

export const memberName = (member: Member | undefined) =>
  member?.fullName?.trim() || member?.email || '';

/** The members with these ids, by id. Ids core doesn't know are left out. */
export const useMembers = (ids: (string | null | undefined)[]) => {
  const wanted = [...new Set(ids.filter((id): id is string => Boolean(id)))].toSorted();
  const { data } = useQuery({
    queryKey: ['core', 'users', wanted],
    queryFn: ({ signal }) => fetchMembers({ ids: wanted.join(','), limit: '100' }, signal),
    enabled: wanted.length > 0,
    staleTime: 5 * 60_000,
  });

  return new Map((data ?? []).map((member) => [member.id, member]));
};

export const useMember = (id: string | null | undefined) => useMembers([id]).get(id ?? '');

/** Active members matching `search`, for pickers. */
export const useMemberSearch = (search: string) =>
  useQuery({
    queryKey: ['core', 'users', 'search', search],
    queryFn: ({ signal }) =>
      fetchMembers({ isActive: 'true', limit: '30', ...(search ? { search } : {}) }, signal),
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  });
