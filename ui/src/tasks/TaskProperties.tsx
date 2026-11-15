import {
  IconBriefcase,
  IconBuilding,
  IconCalendar,
  IconCalendarDue,
  IconCircleCheck,
  IconFlag,
  IconFlag3,
  IconRefresh,
  IconTags,
  IconTriangle,
  IconUser,
  IconUsers,
  IconUsersGroup,
} from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ContactPicker } from '../components/ContactPicker.tsx';
import { DateField } from '../components/DateField.tsx';
import { MemberPicker } from '../components/MemberPicker.tsx';
import { Picker } from '../components/Picker.tsx';
import {
  CyclePicker,
  EstimatePicker,
  MilestonePicker,
  PriorityPicker,
  ProjectPicker,
  StatusPicker,
  TagsPicker,
} from '../components/pickers.tsx';
import { PropertyRow } from '../components/PropertyRow.tsx';
import { ESTIMATE_TYPES, type Task, type TaskChanges, type Team } from '../lib/types.ts';
import { orpc } from '../orpc.ts';
import { overdue } from './TaskCells.tsx';

type RowsProps = { task: Task; team: Team; save: (changes: TaskChanges) => void };

/** Status, priority, assignee and the two dates: the task's state. */
const TaskStateRows = ({ task, save }: RowsProps) => {
  const { t } = useTranslation('operation');

  return (
    <>
      <PropertyRow label={t('status', 'Status')} icon={IconCircleCheck} cell>
        <StatusPicker
          variant="cell"
          teamId={task.teamId}
          value={task.statusId}
          onChange={(statusId) => save({ statusId })}
        />
      </PropertyRow>
      <PropertyRow label={t('priority', 'Priority')} icon={IconFlag} cell>
        <PriorityPicker
          variant="cell"
          value={task.priority}
          onChange={(priority) => save({ priority: priority ?? 0 })}
        />
      </PropertyRow>
      <PropertyRow label={t('assignee', 'Assignee')} icon={IconUser} cell>
        <MemberPicker
          variant="cell"
          teamIds={[task.teamId]}
          value={task.assigneeId}
          onChange={(assigneeId) => save({ assigneeId })}
        />
      </PropertyRow>
      <PropertyRow label={t('start-date', 'Start date')} icon={IconCalendar} cell>
        <DateField
          variant="cell"
          value={task.startDate ? new Date(task.startDate) : null}
          onChange={(startDate) => save({ startDate })}
          placeholder={t('set-date', 'Set date')}
        />
      </PropertyRow>
      <PropertyRow label={t('due-date', 'Due date')} icon={IconCalendarDue} cell>
        <DateField
          variant="cell"
          late={overdue(task)}
          value={task.targetDate ? new Date(task.targetDate) : null}
          onChange={(targetDate) => save({ targetDate })}
          placeholder={t('set-date', 'Set date')}
        />
      </PropertyRow>
    </>
  );
};

/** Team, project, cycle and milestone: where the task sits. */
const TaskPlacementRows = ({ task, team, save }: RowsProps) => {
  const { t } = useTranslation('operation');
  const teams = useQuery(orpc.teams.list.queryOptions({ input: { mine: true } }));

  return (
    <>
      <PropertyRow label={t('team', 'Team')} icon={IconUsersGroup} cell>
        <Picker
          variant="cell"
          options={(teams.data ?? []).map((option) => ({ value: option.id, label: option.name }))}
          value={task.teamId}
          label={t('team', 'Team')}
          display={<span className="truncate">{team.name}</span>}
          onChange={(teamId) => teamId && teamId !== task.teamId && save({ teamId })}
        />
      </PropertyRow>
      <PropertyRow label={t('project', 'Project')} icon={IconBriefcase} cell>
        <ProjectPicker
          variant="cell"
          teamId={task.teamId}
          value={task.projectId}
          onChange={(projectId) => save({ projectId })}
        />
      </PropertyRow>
      {team.cycleEnabled && (
        <PropertyRow label={t('cycle', 'Cycle')} icon={IconRefresh} cell>
          <CyclePicker
            variant="cell"
            teamId={task.teamId}
            value={task.cycleId}
            onChange={(cycleId) => save({ cycleId })}
          />
        </PropertyRow>
      )}
      {task.projectId && (
        <PropertyRow label={t('milestone', 'Milestone')} icon={IconFlag3} cell>
          <MilestonePicker
            variant="cell"
            projectId={task.projectId}
            value={task.milestoneId}
            onChange={(milestoneId) => save({ milestoneId })}
          />
        </PropertyRow>
      )}
    </>
  );
};

/**
 * The task's fields in the old order, each a record table cell that saves
 * when picked; estimate, cycle and milestone only where they apply.
 */
export const TaskProperties = ({ task, team, save }: RowsProps) => {
  const { t } = useTranslation('operation');

  return (
    <div className="flex min-w-0 flex-col gap-1">
      <TaskStateRows task={task} team={team} save={save} />
      <TaskPlacementRows task={task} team={team} save={save} />
      {team.estimateType !== ESTIMATE_TYPES.notInUse && (
        <PropertyRow label={t('estimate', 'Estimate')} icon={IconTriangle} cell>
          <EstimatePicker
            variant="cell"
            team={team}
            value={task.estimatePoint}
            onChange={(estimatePoint) => save({ estimatePoint })}
          />
        </PropertyRow>
      )}
      <PropertyRow label={t('tags', 'Tags')} icon={IconTags} cell>
        <TagsPicker variant="cell" values={task.tagIds} onChange={(tagIds) => save({ tagIds })} />
      </PropertyRow>
      <PropertyRow label={t('customer', 'Customer')} icon={IconUsers} cell>
        <ContactPicker
          kind="customer"
          value={task.customerId}
          onChange={(customerId) => save({ customerId })}
        />
      </PropertyRow>
      <PropertyRow label={t('company', 'Company')} icon={IconBuilding} cell>
        <ContactPicker
          kind="company"
          value={task.companyId}
          onChange={(companyId) => save({ companyId })}
        />
      </PropertyRow>
    </div>
  );
};
