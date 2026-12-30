import { atom } from 'jotai';
import { STATUS_TYPES } from '~/lib/types.ts';
import { PLUGIN } from '~/orpc.ts';

/**
 * "New request": a draft, not a record of its own. A request is a task waiting in its team's
 * Triage status, so once sent it opens as the task (`RequestNew.tsx`).
 */
export const REQUEST_TYPE = `${PLUGIN}:request`;

/** What a request was called before 2026-12-20: links to one still open its task. */
export const OLD_REQUEST_TYPE = `${PLUGIN}:triage`;

export type ReviewMode = 'accept' | 'decline' | 'duplicate';

/**
 * The request whose Accept with a note, Decline or Mark as duplicate form shows in its triage
 * card: started from the card, the header's menu, or the triage page's `a` and `d` keys.
 */
export const reviewAtom = atom<{ id: string; mode: ReviewMode } | null>(null);

/**
 * The triage page's requests in its order, while it shows: a request decided in the panel makes
 * way for the next one, as an inbox does.
 */
export const triageQueueAtom = atom<string[]>([]);

/** The request after `id` in `queue`, else the one before it; null when `id` is not queued. */
export const nextInQueue = (queue: string[], id: string) => {
  const index = queue.indexOf(id);

  if (index < 0) return null;

  return queue[index + 1] ?? queue[index - 1] ?? '';
};

/** A task waiting in triage, to be accepted or declined. */
export const isWaiting = (task: { statusType: number }) => task.statusType === STATUS_TYPES.triage;

/** Asleep until a time still to come: out of the inbox until then. */
export const snoozedUntil = (task: { snoozedUntil: Date | null }, now: number) =>
  task.snoozedUntil && task.snoozedUntil.getTime() > now ? task.snoozedUntil : null;
