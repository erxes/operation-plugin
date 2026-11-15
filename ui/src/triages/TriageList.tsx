import { IconInbox } from '@tabler/icons-react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Button, cn, Kbd, Skeleton, useFormat } from 'erxes-ui';
import { type ReactNode, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { PriorityIcon } from '../components/icons.tsx';
import { MemberAvatar } from '../components/MemberAvatar.tsx';
import { EmptyState, ErrorState } from '../components/States.tsx';
import { taskRef } from '../lib/format.ts';
import { type Member, useMembers } from '../lib/members.ts';
import type { Triage } from '../lib/types.ts';
import { orpc } from '../orpc.ts';
import { DECLINED } from './TriageDetail.tsx';

/** A team's requests, newest first; declined ones only when asked for. */
export const useTriages = (teamId: string, includeDeclined: boolean) =>
  useInfiniteQuery(
    orpc.triages.list.infiniteOptions({
      input: (cursor: string | undefined) => ({ teamId, cursor, limit: 50, includeDeclined }),
      initialPageParam: undefined,
      getNextPageParam: (page) => page.nextCursor ?? undefined,
    }),
  );

/** One request; the picked one scrolls into view as the keys move through the list. */
const TriageItem = ({
  item,
  teamName,
  author,
  picked,
  onSelect,
}: {
  item: Triage;
  teamName: string;
  author: Member | undefined;
  picked: boolean;
  onSelect: (id: string) => void;
}) => {
  const { t } = useTranslation('operation');
  const format = useFormat();
  const ref = useRef<HTMLButtonElement>(null);
  const declined = item.status === DECLINED;

  useEffect(() => {
    if (picked) ref.current?.scrollIntoView({ block: 'nearest' });
  }, [picked]);

  return (
    <li>
      <button
        ref={ref}
        type="button"
        onClick={() => onSelect(item.id)}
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
          <MemberAvatar member={author} />
          <span className="tabular-nums">{taskRef(teamName, item.number)}</span>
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

/** The requests as buttons; the picked one is highlighted. */
export const TriageList = ({
  triages,
  teamName,
  selected,
  showDeclined,
  wide,
  action,
  onSelect,
}: {
  triages: ReturnType<typeof useTriages>;
  teamName: string;
  selected: string | null;
  showDeclined: boolean;
  wide: boolean;
  action: ReactNode;
  onSelect: (id: string) => void;
}) => {
  const { t } = useTranslation('operation');
  const list = triages.data?.pages.flatMap((page) => page.items) ?? [];
  const authors = useMembers(list.map((item) => item.createdBy));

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

  if (list.length === 0) {
    return (
      <EmptyState
        icon={<IconInbox />}
        title={t('triage-empty', 'Nothing to triage')}
        description={
          showDeclined
            ? t('triage-empty-declined', 'No requests, declined or waiting.')
            : t('triage-empty-hint', 'New requests to this team land here.')
        }
        action={action}
      />
    );
  }

  return (
    <>
      <ul>
        {list.map((item) => (
          <TriageItem
            key={item.id}
            item={item}
            teamName={teamName}
            author={authors.get(item.createdBy ?? '')}
            picked={selected === item.id}
            onSelect={onSelect}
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
    </>
  );
};
