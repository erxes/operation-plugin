import {
  IconBriefcase,
  IconBuilding,
  IconCalendar,
  IconCalendarDue,
  IconFlag,
  IconFlag3,
  IconRefresh,
  IconTags,
  IconTriangle,
  IconUser,
  IconUsers,
  IconUsersGroup,
} from '@tabler/icons-react';
import {
  DateField,
  PanelField,
  PanelSection,
  Spinner,
  type TRecordSlotProps,
  usePanelExpanded,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { ContactPicker } from '~/components/ContactPicker.tsx';
import { MemberField } from '~/components/MemberPicker.tsx';
import {
  CyclePicker,
  EstimatePicker,
  MilestonePicker,
  PriorityPicker,
  ProjectPicker,
  TagsPicker,
} from '~/components/pickers.tsx';
import { RecordMeta } from '~/components/RecordMeta.tsx';
import { ErrorState } from '~/components/States.tsx';
import { fromIsoDay, isoDayOf } from '~/lib/format.ts';
import { useMe } from '~/lib/me.ts';
import { ESTIMATE_TYPES, type Task, type TaskChanges, type Team } from '~/lib/types.ts';
import { TaskGitHub } from '@/github/GitHubSection.tsx';
import { overdue, TeamCell } from '@/tasks/TaskCells.tsx';
import { TaskTimeSection } from '@/time/TaskTime.tsx';
import { isWaiting } from '@/triages/record/triageRecord.ts';
import { TaskDescription } from './TaskDescription.tsx';
import { TaskRepeat } from './TaskRepeat.tsx';
import { ParentField, RelationsSection } from './TaskLinks.tsx';
import { useTask, useTaskSave } from './taskRecord.ts';

type RowsProps = {
  task: Task;
  team: Team;
  save: (changes: TaskChanges) => void;
  disabled: boolean;
};

// Laid out as core lays out a customer's Detail tab: headed groups of rows, each value saved as
// it changes. The status is under the task's name (`TaskSubtitle`).

/** Priority, assignee and the two dates: where the work stands. */
const StateRows = ({ task, save, disabled }: RowsProps) => {
  const { t } = useTranslation('operation');

  return (
    <PanelSection title={t('general', 'General')}>
      <PanelField label={t('priority', 'Priority')} icon={IconFlag}>
        <PriorityPicker
          variant="cell"
          disabled={disabled}
          value={task.priority}
          onChange={(priority) => save({ priority: priority ?? 0 })}
        />
      </PanelField>
      <PanelField label={t('assignee', 'Assignee')} icon={IconUser}>
        <MemberField
          disabled={disabled}
          label={t('assignee', 'Assignee')}
          none={t('unassigned', 'Unassigned')}
          teamIds={[task.teamId]}
          value={task.assigneeId}
          onChange={(assigneeId) => save({ assigneeId })}
        />
      </PanelField>
      <PanelField label={t('start-date', 'Start date')} icon={IconCalendar} empty={!task.startDate}>
        <DateField
          aria-label={t('start-date', 'Start date')}
          variant="cell"
          disabled={disabled}
          value={isoDayOf(task.startDate)}
          onSave={(day) => save({ startDate: fromIsoDay(day) })}
          placeholder={t('set-date', 'Set date')}
        />
      </PanelField>
      <PanelField label={t('due-date', 'Due date')} icon={IconCalendarDue}>
        <DateField
          aria-label={t('due-date', 'Due date')}
          variant="cell"
          disabled={disabled}
          value={isoDayOf(task.targetDate)}
          onSave={(day) => save({ targetDate: fromIsoDay(day) })}
          placeholder={t('set-date', 'Set date')}
        >
          {overdue(task) && <IconCalendarDue aria-hidden className="text-destructive" />}
        </DateField>
      </PanelField>
      <TaskRepeat task={task} disabled={disabled} />
    </PanelSection>
  );
};

/** Team, project, cycle, milestone and estimate: where the task sits. */
const PlacementRows = ({ task, team, save, disabled }: RowsProps) => {
  const { t } = useTranslation('operation');

  return (
    <PanelSection title={t('planning', 'Planning')}>
      <PanelField label={t('team', 'Team')} icon={IconUsersGroup}>
        <TeamCell task={task} />
      </PanelField>
      <ParentField task={task} disabled={disabled} save={save} />
      {/* Picked while a request waits in triage, so in view then. */}
      <PanelField
        label={t('project', 'Project')}
        icon={IconBriefcase}
        empty={!task.projectId && !isWaiting(task)}
      >
        <ProjectPicker
          variant="cell"
          disabled={disabled}
          teamId={task.teamId}
          value={task.projectId}
          onChange={(projectId) => save({ projectId })}
        />
      </PanelField>
      {task.projectId && (
        <PanelField label={t('milestone', 'Milestone')} icon={IconFlag3} empty={!task.milestoneId}>
          <MilestonePicker
            variant="cell"
            disabled={disabled}
            projectId={task.projectId}
            value={task.milestoneId}
            onChange={(milestoneId) => save({ milestoneId })}
          />
        </PanelField>
      )}
      {team.cycleEnabled && (
        <PanelField label={t('cycle', 'Cycle')} icon={IconRefresh} empty={!task.cycleId}>
          <CyclePicker
            variant="cell"
            disabled={disabled}
            teamId={task.teamId}
            value={task.cycleId}
            onChange={(cycleId) => save({ cycleId })}
          />
        </PanelField>
      )}
      {team.estimateType !== ESTIMATE_TYPES.notInUse && (
        <PanelField
          label={t('estimate', 'Estimate')}
          icon={IconTriangle}
          empty={task.estimatePoint === null}
        >
          <EstimatePicker
            variant="cell"
            disabled={disabled}
            team={team}
            value={task.estimatePoint}
            onChange={(estimatePoint) => save({ estimatePoint })}
          />
        </PanelField>
      )}
      <PanelField label={t('tags', 'Tags')} icon={IconTags}>
        <TagsPicker
          variant="cell"
          disabled={disabled}
          values={task.tagIds}
          onChange={(tagIds) => save({ tagIds })}
        />
      </PanelField>
    </PanelSection>
  );
};

/** The customer and company the task is for, each opening in core's panel. */
const ContactRows = ({ task, save, disabled }: RowsProps) => {
  const { t } = useTranslation('operation');

  return (
    <PanelSection title={t('contacts', 'Contacts')}>
      <PanelField label={t('customer', 'Customer')} icon={IconUsers} cell={false}>
        <ContactPicker
          kind="customer"
          disabled={disabled}
          value={task.customerId}
          onChange={(customerId) => save({ customerId })}
        />
      </PanelField>
      <PanelField label={t('company', 'Company')} icon={IconBuilding} cell={false}>
        <ContactPicker
          kind="company"
          disabled={disabled}
          value={task.companyId}
          onChange={(companyId) => save({ companyId })}
        />
      </PanelField>
    </PanelSection>
  );
};

/**
 * The Detail tab: in the panel the description, then the task's fields as core draws a
 * customer's. On the task's own page the description is on Overview.
 */
export const TaskDetail = ({ contentId }: TRecordSlotProps) => {
  const me = useMe();
  const expanded = usePanelExpanded();
  const { task, team, error, retry } = useTask(contentId);
  const { save } = useTaskSave(contentId);

  if (error) return <ErrorState error={error} retry={retry} />;

  if (!task || !team) return <Spinner />;

  const rows = { task, team, save, disabled: !me.can('task.update') };

  return (
    <>
      {!expanded && (
        <div className="border-b px-4 py-1 empty:hidden">
          <TaskDescription key={task.id} task={task} disabled={rows.disabled} />
        </div>
      )}
      <StateRows {...rows} />
      <TaskTimeSection task={task} />
      <TaskGitHub task={task} teamKey={team.key} disabled={rows.disabled} />
      <PlacementRows {...rows} />
      <RelationsSection task={task} disabled={rows.disabled} />
      <ContactRows {...rows} />
      <RecordMeta
        createdBy={task.createdBy}
        createdAt={task.createdAt}
        updatedAt={task.updatedAt}
      />
    </>
  );
};
