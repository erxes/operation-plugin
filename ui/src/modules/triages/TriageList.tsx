import { IconInbox } from '@tabler/icons-react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Button, cn, Kbd, Skeleton, useFormat } from 'erxes-ui';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PriorityIcon } from '~/components/icons.tsx';
import { MemberAvatar } from '~/components/MemberAvatar.tsx';
import { EmptyState, ErrorState } from '~/components/States.tsx';
import { taskRef } from '~/lib/format.ts';
import { type Member, useMembers } from '~/lib/members.ts';
import type { Triage } from '~/lib/types.ts';
import { useWide } from '~/lib/useWide.ts';
import { orpc } from '~/orpc.ts';
import { DECLINED, snoozedUntil } from './record/triageRecord.ts';

/** What the triage page lists: its team, the bar's filter and search, and the declined toggle. */
export type TriageFilter = {
  teamId: string;
  includeDeclined: boolean;
  /** Only the snoozed requests; otherwise those asleep stay out. */
  snoozed: boolean;
  filter?: string;
  search?: string;
};

/** A team's requests, newest first; declined ones only when asked for. */
export const useTriages = (filter: TriageFilter) =>
  useInfiniteQuery(
    orpc.triages.list.infiniteOptions({
      input: (cursor: string | undefined) => ({ ...filter, cursor, limit: 50 }),
      initialPageParam: undefined,
      getNextPageParam: (page) => page.nextCursor ?? undefined,
    }),
  );

/** One request; the open one scrolls into view as the keys move through the list. */
const TriageItem = ({
  item,
  teamKey,
  author,
  picked,
  onOpen,
}: {
  item: Triage;
  teamKey: string;
  author: Member | undefined;
  picked: boolean;
  onOpen: (id: string) => void;
}) => {
  const { t } = useTranslation('operation');
  const format = useFormat();
  const ref = useRef<HTMLButtonElement>(null);
  const declined = item.status === DECLINED;
  // Asleep as of when the row first drew; a woken request drops the line on the next load.
  const [drawnAt] = useState(Date.now);
  const asleep = snoozedUntil(item, drawnAt);

  useEffect(() => {
    if (picked) ref.current?.scrollIntoView({ block: 'nearest' });
  }, [picked]);

  return (
    <li>
      <button
        ref={ref}
        type="button"
        onClick={() => onOpen(item.id)}
        aria-current={picked ? 'true' : undefined}
        className={cn(
          'flex w-full flex-col gap-1 border-b px-3 py-2.5 text-left hover:bg-accent/50',
          picked && 'bg-accent',
        )}
      >
        <span
          className={cn('flex items-center gap-2 text-sm font-medium', declined && 'opacity-60')}
        >
          <PriorityIcon priority={item.priority} />
          <span className="truncate">{item.name}</span>
        </span>
        <span className="flex items-center gap-2 text-xs text-muted-foreground">
          <MemberAvatar member={author} pending={Boolean(item.createdBy)} />
          <span className="tabular-nums">{taskRef(teamKey, item.number)}</span>
          <span aria-hidden>·</span>
          {format.dateTime(item.createdAt)}
        </span>
        {declined && (
          <span className="truncate text-xs text-muted-foreground">
            {t('declined-because', 'Declined: {{reason}}', {
              reason: item.declineReason || t('no-reason', 'No reason was given.'),
            })}
          </span>
        )}
        {!declined && asleep && (
          <span className="truncate text-xs text-muted-foreground">
            {t('snoozed-until', 'Snoozed until {{date}}', { date: format.dateTime(asleep) })}
          </span>
        )}
      </button>
    </li>
  );
};

/** j/k, a and d, under the list when there is room for it. */
const KeyHints = () => {
  const { t } = useTranslation('operation');

  return (
    <p className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 border-t px-3 py-2 text-xs text-muted-foreground">
      <span className="flex items-center gap-1">
        <Kbd>J</Kbd>
        <Kbd>K</Kbd>
        {t('key-move', 'move')}
      </span>
      <span className="flex items-center gap-1">
        <Kbd>A</Kbd>
        {t('key-accept', 'accept')}
      </span>
      <span className="flex items-center gap-1">
        <Kbd>D</Kbd>
        {t('key-decline', 'decline')}
      </span>
    </p>
  );
};

export type TriageViewProps = {
  triages: ReturnType<typeof useTriages>;
  teamKey: string;
  /** The request last opened in the panel, from the list or its keys. */
  current: string | null;
  /** The bar narrows the list: an empty one says nothing matches. */
  filtered: boolean;
  showDeclined: boolean;
  action: ReactNode;
  onOpen: (id: string) => void;
};

/** While the requests load, their error, or why there are none. */
export const TriageStates = ({
  triages,
  filtered,
  showDeclined,
  action,
  children,
}: TriageViewProps & { children: ReactNode }) => {
  const { t } = useTranslation('operation');
  const count = triages.data?.pages.reduce((sum, page) => sum + page.items.length, 0) ?? 0;

  if (triages.error) {
    return <ErrorState error={triages.error} retry={() => void triages.refetch()} />;
  }

  if (triages.isPending) {
    return (
      <div className="flex flex-col gap-2 p-3" aria-busy>
        {[0, 1, 2, 3].map((index) => (
          <Skeleton key={index} className="h-14" />
        ))}
      </div>
    );
  }

  if (count === 0) {
    return (
      <EmptyState
        icon={<IconInbox />}
        title={
          filtered
            ? t('triage-no-match', 'No requests match')
            : t('triage-empty', 'Nothing to triage')
        }
        description={
          filtered
            ? t('no-matching-tasks-hint', 'Clear a filter to see more.')
            : showDeclined
              ? t('triage-empty-declined', 'No requests, declined or waiting.')
              : t('triage-empty-hint', 'New requests to this team land here.')
        }
        action={filtered ? undefined : action}
      />
    );
  }

  return <>{children}</>;
};

/** The requests as buttons; the open one is highlighted. */
export const TriageList = (props: TriageViewProps) => {
  const { triages, teamKey, current, onOpen } = props;
  const { t } = useTranslation('operation');
  const wide = useWide();
  const list = triages.data?.pages.flatMap((page) => page.items) ?? [];
  const authors = useMembers(list.map((item) => item.createdBy));

  return (
    <TriageStates {...props}>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto hide-scroll">
        <ul>
          {list.map((item) => (
            <TriageItem
              key={item.id}
              item={item}
              teamKey={teamKey}
              author={authors.get(item.createdBy ?? '')}
              picked={current === item.id}
              onOpen={onOpen}
            />
          ))}
        </ul>
        {triages.hasNextPage && (
          <Button
            variant="ghost"
            className="m-3"
            disabled={triages.isFetchingNextPage}
            onClick={() => void triages.fetchNextPage()}
          >
            {t('load-more', 'Load more')}
          </Button>
        )}
        {wide && <KeyHints />}
      </div>
    </TriageStates>
  );
};
