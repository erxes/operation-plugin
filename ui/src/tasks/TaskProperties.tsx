import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { buttonVariants } from 'erxes-ui';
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

type RowsProps = { task: Task; team: Team; save: (changes: TaskChanges) => void };

/** Team, project, milestone and cycle: where the task sits. */
const TaskPlacementRows = ({ task, team, save }: RowsProps) => {
  const { t } = useTranslation('operation');
  const teams = useQuery(orpc.teams.list.queryOptions({ input: { mine: true } }));

  return (
    <>
      <PropertyRow label={t('team', 'Team')}>
        <Picker
          options={(teams.data ?? []).map((option) => ({ value: option.id, label: option.name }))}
          value={task.teamId}
          label={t('team', 'Team')}
          variant="ghost"
          className="w-full"
          display={<span className="truncate">{team.name}</span>}
          onChange={(teamId) => teamId && teamId !== task.teamId && save({ teamId })}
        />
      </PropertyRow>
      <PropertyRow label={t('project', 'Project')}>
        <ProjectPicker
          variant="ghost"
          className="w-full"
          teamId={task.teamId}
          value={task.projectId}
          onChange={(projectId) => save({ projectId })}
        />
      </PropertyRow>
      {task.projectId && (
        <PropertyRow label={t('milestone', 'Milestone')}>
          <MilestonePicker
            variant="ghost"
            className="w-full"
            projectId={task.projectId}
            value={task.milestoneId}
            onChange={(milestoneId) => save({ milestoneId })}
          />
        </PropertyRow>
      )}
      {team.cycleEnabled && (
        <PropertyRow label={t('cycle', 'Cycle')}>
          <CyclePicker
            variant="ghost"
            className="w-full"
            teamId={task.teamId}
            taskId={task.id}
            value={task.cycleId}
            onChange={(cycleId) => save({ cycleId })}
          />
        </PropertyRow>
      )}
    </>
  );
};

const TaskContacts = ({ task }: { task: Task }) => {
  const { t } = useTranslation('operation');

  return (
    <>
      {task.customerId && (
        <PropertyRow label={t('customer', 'Customer')}>
          <Link
            className={buttonVariants({ variant: 'ghost' })}
            to={`/contacts/customers/${task.customerId}`}
          >
            {t('open-customer', 'Open customer')}
          </Link>
        </PropertyRow>
      )}
      {task.companyId && (
        <PropertyRow label={t('company', 'Company')}>
          <Link
            className={buttonVariants({ variant: 'ghost' })}
            to={`/contacts/companies/${task.companyId}`}
          >
            {t('open-company', 'Open company')}
          </Link>
        </PropertyRow>
      )}
    </>
  );
};

/** The side panel's pickers; each change saves at once. */
export const TaskProperties = ({ task, team, save }: RowsProps) => {
  const { t } = useTranslation('operation');

  return (
    <div className="flex flex-col gap-1.5">
      <PropertyRow label={t('status', 'Status')}>
        <StatusPicker
          variant="ghost"
          className="w-full"
          teamId={task.teamId}
          value={task.statusId}
          onChange={(statusId) => save({ statusId })}
        />
      </PropertyRow>
      <PropertyRow label={t('priority', 'Priority')}>
        <PriorityPicker
          variant="ghost"
          className="w-full"
          value={task.priority}
          onChange={(priority) => save({ priority: priority ?? 0 })}
        />
      </PropertyRow>
      <PropertyRow label={t('assignee', 'Assignee')}>
        <MemberPicker
          variant="ghost"
          className="w-full"
          teamIds={[task.teamId]}
          value={task.assigneeId}
          onChange={(assigneeId) => save({ assigneeId })}
        />
      </PropertyRow>
      <TaskPlacementRows task={task} team={team} save={save} />
      {team.estimateType !== ESTIMATE_TYPES.notInUse && (
        <PropertyRow label={t('estimate', 'Estimate')}>
          <EstimatePicker
            variant="ghost"
            className="w-full"
            team={team}
            value={task.estimatePoint}
            onChange={(estimatePoint) => save({ estimatePoint })}
          />
        </PropertyRow>
      )}
      <PropertyRow label={t('start-date', 'Start date')}>
        <DateField
          value={task.startDate ? new Date(task.startDate) : null}
          onChange={(startDate) => save({ startDate })}
          placeholder={t('set-date', 'Set date')}
        />
      </PropertyRow>
      <PropertyRow label={t('due-date', 'Due date')}>
        <DateField
          value={task.targetDate ? new Date(task.targetDate) : null}
          onChange={(targetDate) => save({ targetDate })}
          placeholder={t('set-date', 'Set date')}
        />
      </PropertyRow>
      <PropertyRow label={t('tags', 'Tags')}>
        <TagsPicker
          variant="ghost"
          className="w-full"
          values={task.tagIds}
          onChange={(tagIds) => save({ tagIds })}
        />
      </PropertyRow>
      <TaskContacts task={task} />
    </div>
  );
};
