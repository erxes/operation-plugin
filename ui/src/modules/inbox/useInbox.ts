import type { Notification } from '@erxes/core-contract';
import { orpc as core } from '@erxes/core-contract/client';
import { useInfiniteQuery, useMutation, useQueries, useQuery } from '@tanstack/react-query';
import { chunks } from '~/lib/chunks.ts';
import { useMutationHandlers } from '~/lib/mutations.ts';
import type { Task } from '~/lib/types.ts';
import { orpc, PLUGIN } from '~/orpc.ts';

// The inbox is core's notifications: Operation's own, and mentions in notes on Operation's
// records, which core sends under its own name. Rows group them by the record they are about.

export const MENTION = 'core.note.mentioned';

/** Core refreshes these when the member's inbox changes, and they poll while it can't push. */
const LIVE = { meta: { live: ['inbox'] }, refetchInterval: 60_000, refetchOnWindowFocus: true };

const PAGE = 50;

/** Mentions on a record of Operation's. */
const isOurs = (notification: Notification) =>
  notification.source === PLUGIN || Boolean(notification.entityType?.startsWith(`${PLUGIN}.`));

const pagesOf = (input: { source: string; kind?: string; unread: boolean }) =>
  core.notifications.list.infiniteOptions({
    input: (cursor: string | undefined) => ({
      source: input.source,
      kind: input.kind,
      unread: input.unread ? ('true' as const) : undefined,
      cursor,
      limit: PAGE,
    }),
    initialPageParam: undefined,
    getNextPageParam: (page) =>
      page.pageInfo.hasNextPage ? (page.pageInfo.endCursor ?? undefined) : undefined,
    ...LIVE,
  });

/** Every notification about one record (or one notification about none), newest first. */
export type InboxRow = {
  key: string;
  latest: Notification;
  notifications: Notification[];
  unreadIds: string[];
};

const keyOf = (notification: Notification) =>
  notification.entityType && notification.entityId
    ? `${notification.entityType}:${notification.entityId}`
    : notification.id;

const rowsOf = (notifications: Notification[]) => {
  const rows = new Map<string, InboxRow>();

  for (const notification of notifications) {
    const key = keyOf(notification);
    const row = rows.get(key) ?? { key, latest: notification, notifications: [], unreadIds: [] };

    row.notifications.push(notification);

    if (!notification.readAt) row.unreadIds.push(notification.id);
    rows.set(key, row);
  }

  return [...rows.values()];
};

const time = (notification: Notification) => Date.parse(notification.createdAt);

/**
 * Operation's notifications and its mentions, merged newest first. A list with more pages
 * bounds the merge at its oldest loaded notification, so nothing it has yet to load would
 * sort above what shows.
 */
export const useInbox = ({ unread }: { unread: boolean }) => {
  const own = useInfiniteQuery(pagesOf({ source: PLUGIN, unread }));
  const mentions = useInfiniteQuery(pagesOf({ source: 'core', kind: MENTION, unread }));
  const lists = [own, mentions];

  const loaded = lists.map((list) => list.data?.pages.flatMap((page) => page.data) ?? []);

  const bounds = lists.flatMap((list, index) => {
    const oldest = loaded[index]?.at(-1);

    return list.hasNextPage && oldest ? [{ list, at: time(oldest) }] : [];
  });

  const bound = bounds.toSorted((a, b) => b.at - a.at)[0];

  const notifications = loaded
    .flat()
    .filter(isOurs)
    .filter((notification) => !bound || time(notification) >= bound.at)
    .toSorted((a, b) => time(b) - time(a));

  return {
    rows: rowsOf(notifications),
    pending: lists.some((list) => list.isPending),
    /** For `ScrollMore`: the list that bounds the merge loads next. */
    more: {
      hasNextPage: Boolean(bound),
      isFetchingNextPage: lists.some((list) => list.isFetchingNextPage),
      fetchNextPage: async () => bound?.list.fetchNextPage(),
      error: own.error ?? mentions.error,
      refetch: () => Promise.all(lists.map((list) => list.refetch())),
    },
  };
};

/** Unread in Operation's inbox: its own count, and its unread mentions (up to a page). */
export const useInboxUnread = () => {
  const own = useQuery(
    core.notifications.unreadCount.queryOptions({ input: { source: PLUGIN }, ...LIVE }),
  );

  const mentions = useQuery(
    core.notifications.list.queryOptions({
      input: { source: 'core', kind: MENTION, unread: 'true', limit: 100 },
      ...LIVE,
      select: (page) => page.data.filter(isOurs).length,
    }),
  );

  return (own.data?.count ?? 0) + (mentions.data ?? 0);
};

/** The tasks the rows are about, by id. */
export const useInboxTasks = (rows: InboxRow[]) => {
  const ids = [
    ...new Set(
      rows.flatMap(({ latest }) =>
        latest.entityType === `${PLUGIN}.task` && latest.entityId ? [latest.entityId] : [],
      ),
    ),
  ].toSorted();

  return useQueries({
    queries: chunks(ids, 100).map((page) => ({
      ...orpc.tasks.byIds.queryOptions({ input: { ids: page } }),
      staleTime: 30_000,
    })),
    combine: (reads) =>
      new Map<string, Task>(
        reads.flatMap((read) => read.data ?? []).map((task) => [task.id, task]),
      ),
  });
};

/** Read, unread, delete and unsubscribe; the bell and every inbox count follow. */
export const useInboxActions = () => {
  const handlers = useMutationHandlers([core.notifications.key()]);
  const markRead = useMutation(core.notifications.markRead.mutationOptions(handlers));

  const remove = useMutation({
    mutationFn: (ids: string[]) =>
      Promise.all(ids.map((id) => core.notifications.remove.call({ id }))),
    ...handlers,
  });

  const unsubscribe = useMutation(
    orpc.tasks.unsubscribe.mutationOptions(useMutationHandlers([orpc.tasks.subscribers.key()])),
  );

  return { markRead, remove, unsubscribe };
};
