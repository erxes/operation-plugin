import {
  type Icon,
  IconAlertSquareRounded,
  IconCalendarPlus,
  IconHash,
  IconLabelFilled,
  IconTags,
  IconUserPlus,
} from '@tabler/icons-react';
import {
  cn,
  RecordTable,
  type RecordTableColumnDef,
  RecordTableInlineCell,
  useFormat,
} from 'erxes-ui';
import type { ComponentType } from 'react';
import { useTranslation } from 'react-i18next';
import { MemberLabel } from '../components/MemberAvatar.tsx';
import { PriorityPicker, TagsPicker } from '../components/pickers.tsx';
import { taskRef } from '../lib/format.ts';
import { useMe } from '../lib/me.ts';
import { useMember } from '../lib/members.ts';
import type { Triage } from '../lib/types.ts';
import { DECLINED, useTriageSave } from './record/triageRecord.ts';
import { TriageStates, type TriageViewProps } from './TriageList.tsx';

type CellProps = { triage: Triage; teamName: string; onOpen: (id: string) => void };

/** The name opens the request in core's panel; a declined one is dimmed. */
const NameCell = ({ triage, onOpen }: CellProps) => (
  <RecordTableInlineCell>
    <RecordTableInlineCell.Anchor onClick={() => onOpen(triage.id)}>
      <span className={cn('truncate', triage.status === DECLINED && 'opacity-60')}>
        {triage.name}
      </span>
    </RecordTableInlineCell.Anchor>
  </RecordTableInlineCell>
);

const IdCell = ({ triage, teamName }: CellProps) => (
  <RecordTableInlineCell>
    <span className="truncate tabular-nums text-muted-foreground">
      {taskRef(teamName, triage.number)}
    </span>
  </RecordTableInlineCell>
);

const PriorityCell = ({ triage }: CellProps) => {
  const me = useMe();
  const { save } = useTriageSave(triage.id);

  return (
    <PriorityPicker
      variant="cell"
      value={triage.priority}
      disabled={!me.can('triage.update')}
      onChange={(priority) => save({ priority: priority ?? 0 })}
    />
  );
};

const TagsCell = ({ triage }: CellProps) => {
  const me = useMe();
  const { save } = useTriageSave(triage.id);

  return (
    <TagsPicker
      variant="cell"
      values={triage.tagIds}
      disabled={!me.can('triage.update')}
      onChange={(tagIds) => save({ tagIds })}
    />
  );
};

const AuthorCell = ({ triage }: CellProps) => (
  <RecordTableInlineCell>
    <MemberLabel member={useMember(triage.createdBy)} />
  </RecordTableInlineCell>
);

const CreatedCell = ({ triage }: CellProps) => (
  <RecordTableInlineCell>
    <span className="truncate">{useFormat().dateTime(triage.createdAt)}</span>
  </RecordTableInlineCell>
);

/** The table's columns; each cell gets the row, the team's name and the opener. */
const useColumns = (
  teamName: string,
  onOpen: (id: string) => void,
): RecordTableColumnDef<Triage>[] => {
  const { t } = useTranslation('operation');

  const column = (
    id: string,
    head: { label: string; icon: Icon },
    Cell: ComponentType<CellProps>,
    size: number,
  ): RecordTableColumnDef<Triage> => ({
    id,
    header: () => <RecordTable.InlineHead label={head.label} icon={head.icon} />,
    cell: ({ row }) => <Cell triage={row.original} teamName={teamName} onOpen={onOpen} />,
    size,
  });

  return [
    column('name', { label: t('name', 'Name'), icon: IconLabelFilled }, NameCell, 280),
    column('id', { label: t('id', 'ID'), icon: IconHash }, IdCell, 100),
    column(
      'priority',
      { label: t('priority', 'Priority'), icon: IconAlertSquareRounded },
      PriorityCell,
      170,
    ),
    column(
      'createdBy',
      { label: t('requested-by-label', 'Requested by'), icon: IconUserPlus },
      AuthorCell,
      200,
    ),
    column('tags', { label: t('tags', 'Tags'), icon: IconTags }, TagsCell, 200),
    column(
      'createdAt',
      { label: t('created', 'Created'), icon: IconCalendarPlus },
      CreatedCell,
      200,
    ),
  ];
};

/** The requests as a record table that loads more as it scrolls. */
export const TriageTable = (props: TriageViewProps) => {
  const { triages, teamName, onOpen } = props;
  const rows = triages.data?.pages.flatMap((page) => page.items) ?? [];
  const columns = useColumns(teamName, onOpen);

  return (
    <TriageStates {...props}>
      <RecordTable.Provider
        columns={columns}
        data={rows}
        stickyColumns={['name']}
        className="m-3"
        tableId="operation_triages"
      >
        <RecordTable.CursorProvider
          hasPreviousPage={false}
          hasNextPage={triages.hasNextPage}
          loading={triages.isFetchingNextPage}
          dataLength={rows.length}
        >
          <RecordTable>
            <RecordTable.Header />
            <RecordTable.Body>
              <RecordTable.RowList />
              <RecordTable.CursorForwardSkeleton
                handleFetchMore={() => void triages.fetchNextPage()}
              />
            </RecordTable.Body>
          </RecordTable>
        </RecordTable.CursorProvider>
      </RecordTable.Provider>
    </TriageStates>
  );
};
