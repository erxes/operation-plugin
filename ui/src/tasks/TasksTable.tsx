import { RecordTable } from 'erxes-ui';
import type { ReactNode } from 'react';
import type { Task } from '../lib/types.ts';
import { useTaskColumns } from './taskColumns.tsx';
import { TasksCommandBar } from './TasksCommandBar.tsx';
import { useRowKeys } from './useTaskKeys.ts';
import type { useTasks } from './useTasks.ts';

/** The table's selection: its keys and the command bar. */
const TableSelection = ({ rows }: { rows: Task[] }) => {
  const { table } = RecordTable.useRecordTable();
  const selection = RecordTable.useRecordTableState((state) => state.rowSelection);
  const clear = () => table.resetRowSelection(true);

  useRowKeys({ toggle: (id) => table.getRow(id).toggleSelected(), clear });

  return <TasksCommandBar tasks={rows.filter((task) => selection[task.id])} onClear={clear} />;
};

/** The tasks as a record table that loads more as it scrolls, with the selection's command bar. */
export const TasksTable = ({
  query,
  tasks,
  empty,
}: {
  query: ReturnType<typeof useTasks>;
  tasks: Task[];
  empty: ReactNode;
}) => (
  <RecordTable.Provider
    columns={useTaskColumns()}
    data={tasks}
    stickyColumns={['more', 'checkbox', 'name']}
    className="m-3"
    tableId="operation_tasks"
  >
    <RecordTable.CursorProvider
      hasPreviousPage={false}
      hasNextPage={query.hasNextPage}
      loading={query.isFetchingNextPage}
      dataLength={tasks.length}
    >
      <RecordTable>
        <RecordTable.Header />
        <RecordTable.Body>
          {query.isPending ? <RecordTable.RowSkeleton rows={32} /> : <RecordTable.RowList />}
          <RecordTable.CursorForwardSkeleton handleFetchMore={() => void query.fetchNextPage()} />
        </RecordTable.Body>
      </RecordTable>
    </RecordTable.CursorProvider>
    {!query.isPending && !tasks.length && empty}
    <TableSelection rows={tasks} />
  </RecordTable.Provider>
);
