import {
  type Icon,
  IconAlertSquareRounded,
  IconCalendarFilled,
  IconClipboard,
  IconEdit,
  IconLabelFilled,
  IconProgressCheck,
  IconRestore,
  IconSquareRotated,
  IconTags,
  IconTriangle,
  IconUser,
  IconUsersGroup,
} from '@tabler/icons-react';
import { Combobox, Command, Popover, RecordTable, type RecordTableColumnDef } from 'erxes-ui';
import type { ComponentType } from 'react';
import { useTranslation } from 'react-i18next';
import type { Task } from '../lib/types.ts';
import {
  AssigneeCell,
  CycleCell,
  DateCell,
  EstimateCell,
  MilestoneCell,
  NameCell,
  PriorityCell,
  ProjectCell,
  StatusCell,
  TagsCell,
  TeamCell,
} from './TaskCells.tsx';
import { useOpenTask } from './useTaskPanel.ts';

/** The row's menu: open the task. */
const MoreCell = ({ task }: { task: Task }) => {
  const { t } = useTranslation('operation');
  const openTask = useOpenTask();

  return (
    <Popover>
      <Popover.Trigger render={<RecordTable.MoreButton className="h-full w-full" />} />
      <Combobox.Content>
        <Command shouldFilter={false}>
          <Command.List>
            <Command.Item value="edit" onSelect={() => openTask(task.id)}>
              <IconEdit /> {t('edit', 'Edit')}
            </Command.Item>
          </Command.List>
        </Command>
      </Combobox.Content>
    </Popover>
  );
};

/** A property's column: its head (label and icon) and its cell. */
const column = (
  id: string,
  head: { label: string; icon: Icon },
  Cell: ComponentType<{ task: Task }>,
  size: number,
): RecordTableColumnDef<Task> => ({
  id,
  header: () => <RecordTable.InlineHead label={head.label} icon={head.icon} />,
  cell: ({ row }) => <Cell task={row.original} />,
  size,
});

const StartDateCell = ({ task }: { task: Task }) => <DateCell task={task} field="startDate" />;

const DueDateCell = ({ task }: { task: Task }) => <DateCell task={task} field="targetDate" />;

/** The tasks table's columns, each property changed in its cell. */
export const useTaskColumns = (): RecordTableColumnDef<Task>[] => {
  const { t } = useTranslation('operation');

  return [
    {
      id: 'more',
      header: () => <RecordTable.ColumnSelector />,
      cell: ({ row }) => <MoreCell task={row.original} />,
      size: 33,
    },
    RecordTable.checkboxColumnOf<Task>(),
    column('name', { label: t('name', 'Name'), icon: IconLabelFilled }, NameCell, 240),
    column('status', { label: t('status', 'Status'), icon: IconProgressCheck }, StatusCell, 170),
    column('assignee', { label: t('assignee', 'Assignee'), icon: IconUser }, AssigneeCell, 240),
    column(
      'priority',
      { label: t('priority', 'Priority'), icon: IconAlertSquareRounded },
      PriorityCell,
      170,
    ),
    column(
      'estimate',
      { label: t('estimate-point', 'Estimate point'), icon: IconTriangle },
      EstimateCell,
      170,
    ),
    column('cycle', { label: t('cycle', 'Cycle'), icon: IconRestore }, CycleCell, 170),
    column('project', { label: t('project', 'Project'), icon: IconClipboard }, ProjectCell, 240),
    column(
      'milestone',
      { label: t('milestone', 'Milestone'), icon: IconSquareRotated },
      MilestoneCell,
      200,
    ),
    column('team', { label: t('team', 'Team'), icon: IconUsersGroup }, TeamCell, 180),
    column('tags', { label: t('tags', 'Tags'), icon: IconTags }, TagsCell, 200),
    column(
      'startDate',
      { label: t('start-date', 'Start date'), icon: IconCalendarFilled },
      StartDateCell,
      200,
    ),
    column(
      'targetDate',
      { label: t('due-date', 'Due date'), icon: IconCalendarFilled },
      DueDateCell,
      200,
    ),
  ];
};
