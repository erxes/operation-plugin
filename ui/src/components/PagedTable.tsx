import { RecordTable } from 'erxes-ui';

/** The infinite query a paged table reads: whether there is a next page, and how to load it. */
type Pages = {
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => Promise<unknown>;
};

/**
 * A record table's header and rows, inside its `RecordTable.Provider`, loading the next page as
 * the last row scrolls into view. `pending` shows skeleton rows until the first page arrives.
 */
export const PagedTable = ({
  pages,
  count,
  pending = false,
}: {
  pages: Pages;
  count: number;
  pending?: boolean;
}) => (
  <RecordTable.CursorProvider
    hasPreviousPage={false}
    hasNextPage={pages.hasNextPage}
    loading={pages.isFetchingNextPage}
    dataLength={count}
  >
    <RecordTable>
      <RecordTable.Header />
      <RecordTable.Body>
        {pending ? <RecordTable.RowSkeleton rows={32} /> : <RecordTable.RowList />}
        <RecordTable.CursorForwardSkeleton handleFetchMore={() => void pages.fetchNextPage()} />
      </RecordTable.Body>
    </RecordTable>
  </RecordTable.CursorProvider>
);
