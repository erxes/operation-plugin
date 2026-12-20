import { atom } from 'jotai';
import { STATUS_TYPES } from '~/lib/types.ts';
import { PLUGIN } from '~/orpc.ts';

/**
 * "New request": a draft, not a record of its own. A request is a task waiting in its team's
 * Triage status, so once sent it opens as the task (`RequestNew.tsx`).
 */
export const REQUEST_TYPE = `${PLUGIN}:request`;

export type ReviewMode = 'accept' | 'decline' | 'duplicate';

/**
 * The request whose Accept, Decline or Mark as duplicate form shows on its Detail tab: started
 * from the header's buttons or menu, or the triage page's `a` and `d` keys.
 */
export const reviewAtom = atom<{ id: string; mode: ReviewMode } | null>(null);

/** A task waiting in triage, to be accepted or declined. */
export const isWaiting = (task: { statusType: number }) => task.statusType === STATUS_TYPES.triage;

/** Asleep until a time still to come: out of the inbox until then. */
export const snoozedUntil = (task: { snoozedUntil: Date | null }, now: number) =>
  task.snoozedUntil && task.snoozedUntil.getTime() > now ? task.snoozedUntil : null;
