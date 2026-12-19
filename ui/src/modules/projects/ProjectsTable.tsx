import {
  type Icon,
  IconActivityHeartbeat,
  IconAlertSquareRounded,
  IconCalendar,
  IconCalendarDue,
  IconChartBar,
  IconLabelFilled,
  IconProgressCheck,
  IconUser,
  IconUsersGroup,
} from '@tabler/icons-react';
import {
  DateField,
  RecordTable,
  type RecordTableColumnDef,
  RecordTableInlineCell,
  useOpenRecord,
} from 'erxes-ui';
import type { ComponentType } from 'react';
import { useTranslation } from 'react-i18next';
import { MemberPicker } from '~/components/MemberPicker.tsx';
import { PriorityPicker } from '~/components/pickers.tsx';
import { HealthMark } from '~/components/projectIcons.tsx';
import { ProjectStatusPicker } from '~/components/projectPickers.tsx';
import { fromIsoDay, isoDayOf } from '~/lib/format.ts';
import { useMe } from '~/lib/me.ts';
import type { ProjectChanges, ProjectSummary } from '~/lib/types.ts';
import { useTeamsById } from '@/tasks/useTasks.ts';
import { PROJECT_TYPE } from './record/projectRecord.ts';
import { ProgressCell, useProjectUpdate } from './ProjectRow.tsx';
import { type ProjectListData, SORTS, useProjectSort } from './useProjectList.ts';
import { PagedTable } from '~/components/PagedTable.tsx';

type CellProps = { project: ProjectSummary; list: ProjectListData };

/** The cell's change; read-only members see the values only. */
const useCell = (project: ProjectSummary) => {
  const me = useMe();
  const update = useProjectUpdate();

  return {
    disabled: !me.can('project.update'),
    change: (changes: ProjectChanges) => update.mutate({ id: project.id, ...changes }),
  };
};

/** The name opens the project in core's panel. */
const NameCell = ({ project }: CellProps) => {
  const { open } = useOpenRecord();

  return (
    <RecordTableInlineCell>
      <RecordTableInlineCell.Anchor
        onClick={() => open({ contentType: PROJECT_TYPE, contentId: project.id })}
      >
        <span className="truncate">{project.name}</span>
      </RecordTableInlineCell.Anchor>
    </RecordTableInlineCell>
  );
};

const StatusCell = ({ project }: CellProps) => {
  const { disabled, change } = useCell(project);

  return (
    <ProjectStatusPicker
      variant="cell"
      disabled={disabled}
      value={project.status}
      onChange={(status) => change({ status })}
    />
  );
};

const PriorityCell = ({ project }: CellProps) => {
  const { disabled, change } = useCell(project);

  return (
    <PriorityPicker
      variant="cell"
      disabled={disabled}
      value={project.priority}
      onChange={(priority) => change({ priority: priority ?? 0 })}
    />
  );
};

const LeadCell = ({ project }: CellProps) => {
  const { t } = useTranslation('operation');
  const { disabled, change } = useCell(project);

  return (
    <MemberPicker
      variant="cell"
      label={t('lead', 'Lead')}
      none={t('no-lead', 'No lead')}
      disabled={disabled}
      value={project.leadId}
      onChange={(leadId) => change({ leadId })}
    />
  );
};

const TeamsCell = ({ project }: CellProps) => {
  const teamsById = useTeamsById();

  return (
    <RecordTableInlineCell>
      <span className="truncate">
        {project.teamIds
          .map((id) => teamsById.get(id)?.name)
          .filter(Boolean)
          .join(', ')}
      </span>
    </RecordTableInlineCell>
  );
};

const TargetDateCell = ({ project }: CellProps) => {
  const { t } = useTranslation('operation');
  const { disabled, change } = useCell(project);

  return (
    <DateField
      variant="cell"
      aria-label={t('target-date', 'Target date')}
      placeholder={t('target-date', 'Target date')}
      disabled={disabled}
      value={isoDayOf(project.targetDate)}
      onSave={(day) => change({ targetDate: fromIsoDay(day) })}
    >
      <IconCalendar aria-hidden />
    </DateField>
  );
};

const ProgressColumnCell = ({ project, list }: CellProps) => (
  <RecordTableInlineCell>
    <ProgressCell
      progress={list.progressOf.get(project.id)}
      className="flex w-full items-center gap-2"
    />
  </RecordTableInlineCell>
);

/** The latest update's health; none until one is posted. */
const HealthCell = ({ project }: CellProps) => (
  <RecordTableInlineCell>
    {project.health && <HealthMark health={project.health} label />}
  </RecordTableInlineCell>
);

/** The table's columns; each cell gets the row and the list (its progress). */
const useColumns = (list: ProjectListData, showTeams: boolean) => {
  const { t } = useTranslation('operation');

  const column = (
    id: string,
    head: { label: string; icon: Icon },
    Cell: ComponentType<CellProps>,
    size: number,
  ): RecordTableColumnDef<ProjectSummary> => ({
    id,
    header: () => <RecordTable.InlineHead label={head.label} icon={head.icon} />,
    cell: ({ row }) => <Cell project={row.original} list={list} />,
    size,
  });

  return [
    column('name', { label: t('name', 'Name'), icon: IconLabelFilled }, NameCell, 280),
    column('status', { label: t('status', 'Status'), icon: IconProgressCheck }, StatusCell, 170),
    column(
      'health',
      { label: t('health', 'Health'), icon: IconActivityHeartbeat },
      HealthCell,
      140,
    ),
    column(
      'priority',
      { label: t('priority', 'Priority'), icon: IconAlertSquareRounded },
      PriorityCell,
      170,
    ),
    column('lead', { label: t('lead', 'Lead'), icon: IconUser }, LeadCell, 220),
    ...(showTeams
      ? [column('teams', { label: t('teams', 'Teams'), icon: IconUsersGroup }, TeamsCell, 200)]
      : []),
    column(
      'targetDate',
      { label: t('target-date', 'Target date'), icon: IconCalendarDue },
      TargetDateCell,
      200,
    ),
    column(
      'progress',
      { label: t('progress', 'Progress'), icon: IconChartBar },
      ProgressColumnCell,
      180,
    ),
  ];
};

/** The projects as a record table that loads more as it scrolls; a header click sorts by it. */
export const ProjectsTable = ({
  list,
  showTeams,
}: {
  list: ProjectListData;
  showTeams: boolean;
}) => {
  const { query, projects } = list;
  const { tableSort, setTableSort } = useProjectSort();

  return (
    <RecordTable.Provider
      columns={useColumns(list, showTeams)}
      data={projects}
      sort={tableSort}
      sortable={SORTS}
      onSortChange={setTableSort}
      stickyColumns={['name']}
      className="m-3"
      tableId="operation_projects"
    >
      <PagedTable pages={query} count={projects.length} />
    </RecordTable.Provider>
  );
};
