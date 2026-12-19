import { useMutation, useQuery } from '@tanstack/react-query';
import type { TRecordContacts } from 'erxes-ui';
import { atom } from 'jotai';
import { paths } from '~/layout/paths.ts';
import { useLive } from '~/lib/live.ts';
import { useMutationHandlers } from '~/lib/mutations.ts';
import { STATUS_TYPES, type TriageChanges } from '~/lib/types.ts';
import { orpc, PLUGIN } from '~/orpc.ts';

/** A request in core's side panel: `useOpenRecord().open({ contentType: TRIAGE_TYPE, contentId })`. */
export const TRIAGE_TYPE = `${PLUGIN}:triage`;

/** The request's timeline in core: the manifest's `timelines` type, for the Activity tab. */
export const TRIAGE_TIMELINE = `${PLUGIN}.triage`;

/** The request on its own page, where its panel's expand button leads. */
export const triagePath = paths.triage;

/** A declined request's status; it stays, with its reason, under "Show declined". */
export const DECLINED = STATUS_TYPES.cancelled;

export type ReviewMode = 'accept' | 'decline' | 'duplicate';

/**
 * The request whose Accept, Decline or Mark as duplicate form shows on its Detail tab: started
 * from the header's menu, the tab's buttons or the triage page's `a` and `d` keys.
 */
export const reviewAtom = atom<{ id: string; mode: ReviewMode } | null>(null);

/** Asleep until a time still to come: out of the inbox until then. */
export const snoozedUntil = (triage: { snoozedUntil: Date | null }, now: number) =>
  triage.snoozedUntil && triage.snoozedUntil.getTime() > now ? triage.snoozedUntil : null;

/**
 * Requests accepted here. Each is gone, so its views (and core's query of its contacts) keep what
 * they show until the panel moves to its task, and never ask for it again: that would answer 404.
 * Read when a query would fetch, so a view that doesn't redraw stops too.
 */
const accepted = new Set<string>();

/** Marks `id` accepted: see `accepted`. Returns the undo, for an accept that failed. */
export const markAccepted = (id: string) => {
  accepted.add(id);

  return () => void accepted.delete(id);
};

/** A query's `enabled` for request `id`: off once it is accepted. */
export const notAccepted = (id: string) => () => !accepted.has(id);

/** The request a panel shows, and its team; its slots share these queries, kept live. */
export const useTriage = (id: string) => {
  const triage = useQuery({
    ...orpc.triages.get.queryOptions({ input: { id } }),
    enabled: notAccepted(id),
  });

  const team = useQuery({
    ...orpc.teams.get.queryOptions({ input: { id: triage.data?.teamId ?? '' } }),
    enabled: Boolean(triage.data),
  });

  useLive(['triages'], [orpc.triages.get.key({ input: { id } })]);

  return {
    triage: triage.data,
    team: team.data,
    error: triage.error ?? team.error,
    retry: () => void (triage.error ? triage.refetch() : team.refetch()),
  };
};

/** Saves a change to a request, refreshing the lists it shows in. */
export const useTriageSave = (id: string) => {
  const update = useMutation(
    orpc.triages.update.mutationOptions(useMutationHandlers([orpc.triages.key()])),
  );

  return { update, save: (changes: TriageChanges) => update.mutate({ id, ...changes }) };
};

/**
 * The request's customer and company, for the relation tabs other plugins add to it. Under the
 * request's own key, so a change to it refetches them.
 */
export const triageContacts = (id: string) => ({
  queryKey: [...orpc.triages.get.queryKey({ input: { id } }), 'contacts'],
  enabled: notAccepted(id),
  queryFn: async ({ signal }: { signal: AbortSignal }): Promise<TRecordContacts> => {
    const triage = await orpc.triages.get.call({ id }, { signal });

    return {
      customerIds: triage.customerId ? [triage.customerId] : [],
      companyIds: triage.companyId ? [triage.companyId] : [],
    };
  },
});
