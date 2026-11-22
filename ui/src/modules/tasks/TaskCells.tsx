import { IconCalendar } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import {
  DateField,
  IconComponent,
  Input,
  Popover,
  RecordTableInlineCell,
  toIsoDay,
} from 'erxes-ui';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MemberPicker } from '~/components/MemberPicker.tsx';
import { Picker } from '~/components/Picker.tsx';
import {
  CyclePicker,
  EstimatePicker,
  MilestonePicker,
  PriorityPicker,
  ProjectPicker,
  StatusPicker,
  TagsPicker,
} from '~/components/pickers.tsx';
import { fromIsoDay, isoDayOf } from '~/lib/format.ts';
import { useMe } from '~/lib/me.ts';
import { ESTIMATE_TYPES, STATUS_TYPES, type Task } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { useTaskUpdate } from './useTaskChanges.ts';
import { useTaskMove } from './useTaskMove.ts';
import { useOpenTask } from './useOpenTask.ts';
import { useTeamsById } from './useTasks.ts';

type CellProps = { task: Task };

/** The row's change, shown at once; read-only members see the values only. */
const useCell = (task: Task) => {
  const me = useMe();
  const update = useTaskUpdate();

  return {
    disabled: !me.can('task.update'),
    change: (changes: Parameters<typeof update.change>[1], shown?: Partial<Task>) =>
      void update.change(task, changes, shown),
  };
};

/** A cell the task's team doesn't use, such as cycles with cycles off. */
const Blank = ({ children }: { children?: ReactNode }) => (
  <RecordTableInlineCell>{children}</RecordTableInlineCell>
);

/** The name opens the task; the rest of the cell renames it. */
export const NameCell = ({ task }: CellProps) => {
  const openTask = useOpenTask();
  const { disabled, change } = useCell(task);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(task.name);

  const save = () => {
    const next = name.trim();

    if (next && next !== task.name) change({ name: next });
  };

  const anchor = (
    <RecordTableInlineCell.Anchor onClick={() => openTask(task.id)}>
      <span className="truncate">{task.name}</span>
    </RecordTableInlineCell.Anchor>
  );

  if (disabled) return <Blank>{anchor}</Blank>;

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);

        if (next) setName(task.name);
        else save();
      }}
    >
      <RecordTableInlineCell.Trigger data-task-row={task.id}>
        {anchor}
      </RecordTableInlineCell.Trigger>
      <RecordTableInlineCell.Content className="min-w-72">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            setOpen(false);
            save();
          }}
        >
          <Input value={name} onChange={(event) => setName(event.target.value)} />
        </form>
      </RecordTableInlineCell.Content>
    </Popover>
  );
};

export const StatusCell = ({ task }: CellProps) => {
  const { disabled, change } = useCell(task);

  const { data = [] } = useQuery(
    orpc.statuses.list.queryOptions({ input: { teamId: task.teamId } }),
  );

  return (
    <StatusPicker
      variant="cell"
      teamId={task.teamId}
      value={task.statusId}
      disabled={disabled}
      onChange={(statusId) =>
        change({ statusId }, { statusType: data.find((status) => status.id === statusId)?.type })
      }
    />
  );
};

export const AssigneeCell = ({ task }: CellProps) => {
  const { t } = useTranslation('operation');
  const { disabled, change } = useCell(task);

  return (
    <MemberPicker
      variant="cell"
      teamIds={[task.teamId]}
      value={task.assigneeId}
      placeholder={t('select-assignee', 'Select assignee')}
      disabled={disabled}
      onChange={(assigneeId) => change({ assigneeId })}
    />
  );
};

export const PriorityCell = ({ task }: CellProps) => {
  const { disabled, change } = useCell(task);

  return (
    <PriorityPicker
      variant="cell"
      value={task.priority}
      disabled={disabled}
      onChange={(priority) => change({ priority: priority ?? 0 })}
    />
  );
};

export const EstimateCell = ({ task }: CellProps) => {
  const { t } = useTranslation('operation');
  const { disabled, change } = useCell(task);
  const team = useTeamsById().get(task.teamId);

  if (!team || team.estimateType === ESTIMATE_TYPES.notInUse) return <Blank />;

  return (
    <EstimatePicker
      variant="cell"
      team={team}
      value={task.estimatePoint}
      placeholder={t('select-estimate', 'Select estimate')}
      disabled={disabled}
      onChange={(estimatePoint) => change({ estimatePoint })}
    />
  );
};

export const CycleCell = ({ task }: CellProps) => {
  const { disabled, change } = useCell(task);
  const team = useTeamsById().get(task.teamId);

  if (!team?.cycleEnabled) return <Blank />;

  return (
    <CyclePicker
      variant="cell"
      teamId={task.teamId}
      value={task.cycleId}
      disabled={disabled}
      onChange={(cycleId) => change({ cycleId })}
    />
  );
};

export const ProjectCell = ({ task }: CellProps) => {
  const { disabled, change } = useCell(task);

  return (
    <ProjectPicker
      variant="cell"
      teamId={task.teamId}
      value={task.projectId}
      disabled={disabled}
      onChange={(projectId) => change({ projectId, milestoneId: null })}
    />
  );
};

export const MilestoneCell = ({ task }: CellProps) => {
  const { disabled, change } = useCell(task);

  if (!task.projectId) return <Blank />;

  return (
    <MilestonePicker
      variant="cell"
      projectId={task.projectId}
      value={task.milestoneId}
      disabled={disabled}
      onChange={(milestoneId) => change({ milestoneId })}
    />
  );
};

/** Picking another team moves the task, as "Move to team" does. */
export const TeamCell = ({ task }: CellProps) => {
  const { t } = useTranslation('operation');
  const { disabled } = useCell(task);
  const { teams, moveTo, pending } = useTaskMove(task);
  const team = teams.data?.find((each) => each.id === task.teamId);

  return (
    <Picker
      variant="cell"
      label={t('team', 'Team')}
      value={task.teamId}
      disabled={disabled || pending}
      display={
        team && (
          <>
            <IconComponent name={team.icon} className="size-4 shrink-0" />
            <span className="truncate">{team.name}</span>
          </>
        )
      }
      onChange={(teamId) => teamId && teamId !== task.teamId && moveTo(teamId)}
      options={(teams.data ?? []).map((each) => ({
        value: each.id,
        label: each.name,
        icon: <IconComponent name={each.icon} className="size-4 shrink-0" />,
      }))}
    />
  );
};

export const TagsCell = ({ task }: CellProps) => {
  const { disabled, change } = useCell(task);

  return (
    <TagsPicker
      variant="cell"
      values={task.tagIds}
      disabled={disabled}
      onChange={(tagIds) => change({ tagIds })}
    />
  );
};

/** Open, and its due day has ended: a task due today isn't late yet; the date shows in red. */
export const overdue = (task: Task) =>
  task.targetDate !== null &&
  task.statusType !== STATUS_TYPES.completed &&
  task.statusType !== STATUS_TYPES.cancelled &&
  toIsoDay(new Date(task.targetDate)) < toIsoDay(new Date());

export const DateCell = ({ task, field }: CellProps & { field: 'startDate' | 'targetDate' }) => {
  const { t } = useTranslation('operation');
  const { disabled, change } = useCell(task);
  const value = task[field];

  return (
    <DateField
      aria-label={field === 'startDate' ? t('start-date', 'Start date') : t('due-date', 'Due date')}
      variant="cell"
      disabled={disabled}
      value={isoDayOf(value)}
      placeholder={
        field === 'startDate' ? t('start-date', 'Start date') : t('due-date', 'Due date')
      }
      onSave={(day) => change({ [field]: fromIsoDay(day) })}
    >
      <IconCalendar
        aria-hidden
        className={field === 'targetDate' && overdue(task) ? 'text-destructive' : undefined}
      />
    </DateField>
  );
};
