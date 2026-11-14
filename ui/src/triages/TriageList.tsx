import { IconInbox } from '@tabler/icons-react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Button, cn, Skeleton } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { PriorityIcon } from '../components/icons.tsx';
import { MemberAvatar } from '../components/MemberAvatar.tsx';
import { EmptyState, ErrorState } from '../components/States.tsx';
import { dateTime } from '../lib/format.ts';
import { useMembers } from '../lib/members.ts';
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

/** The requests as buttons; the picked one is highlighted. */
export const TriageList = ({
  triages,
  selected,
  onSelect,
}: {
  triages: ReturnType<typeof useTriages>;
  selected: string | null;
  onSelect: (id: string) => void;
}) => {
  const { t } = useTranslation('operation');
  const list = triages.data?.pages.flatMap((page) => page.items) ?? [];
  const authors = useMembers(list.map((item) => item.createdBy));

  return (
    <>
      {triages.error && <ErrorState error={triages.error} />}
      {triages.isPending && (
        <div className="flex flex-col gap-2 p-3">
          {[0, 1, 2, 3].map((index) => (
            <Skeleton key={index} className="h-14" />
          ))}
        </div>
      )}
      {!triages.isPending && list.length === 0 && (
        <EmptyState
          icon={<IconInbox />}
          title={t('triage-empty', 'Nothing to triage')}
          description={t('triage-empty-hint', 'New requests to this team land here.')}
        />
      )}
      <ul>
        {list.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              onClick={() => onSelect(item.id)}
              aria-current={selected === item.id ? 'true' : undefined}
              className={cn(
                'flex w-full flex-col gap-1 border-b px-3 py-2.5 text-left hover:bg-accent/50',
                selected === item.id && 'bg-accent',
                item.status === DECLINED && 'opacity-60',
              )}
            >
              <span className="flex items-center gap-2 text-sm font-medium">
                <PriorityIcon priority={item.priority} />
                <span className="truncate">{item.name}</span>
              </span>
              <span className="flex items-center gap-2 text-xs text-muted-foreground">
                <MemberAvatar member={authors.get(item.createdBy ?? '')} />
                {dateTime(item.createdAt)}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {triages.hasNextPage && (
        <Button variant="ghost" className="m-3" onClick={() => void triages.fetchNextPage()}>
          {t('load-more', 'Load more')}
        </Button>
      )}
    </>
  );
};
