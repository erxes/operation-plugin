import { Skeleton } from 'erxes-ui';
import { RowError } from '~/components/States.tsx';
import { useLoadMore } from '~/lib/useLoadMore.ts';

type Pages = Parameters<typeof useLoadMore>[0] & {
  error: Error | null;
  refetch: () => Promise<unknown>;
};

/**
 * Under a list's rows: skeleton rows while a page loads, and the point that loads the next as it
 * scrolls into view.
 */
export const ScrollMore = ({ query, pending }: { query: Pages; pending: boolean }) => {
  const sentinel = useLoadMore(query);

  if (query.error) return <RowError error={query.error} retry={() => void query.refetch()} />;

  return (
    <>
      {(pending || query.isFetchingNextPage) && (
        <div aria-hidden className="flex flex-col gap-1 p-2">
          {[0, 1, 2].map((key) => (
            <Skeleton key={key} className="h-9" />
          ))}
        </div>
      )}
      <div ref={sentinel} className="h-px" aria-hidden />
    </>
  );
};
