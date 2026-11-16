import {
  IconBriefcase,
  IconBuilding,
  IconCalendar,
  IconCalendarDue,
  IconCircleCheck,
  IconFileText,
  IconFlag,
  IconFlag3,
  IconRefresh,
  IconTags,
  IconTriangle,
  IconUser,
  IconUsers,
} from '@tabler/icons-react';
import { Editor, PanelFormRow } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { ContactPicker } from '../../components/ContactPicker.tsx';
import { DateField } from '../../components/DateField.tsx';
import { MemberPicker } from '../../components/MemberPicker.tsx';
import {
  CyclePicker,
  EstimatePicker,
  MilestonePicker,
  PriorityPicker,
  ProjectPicker,
  StatusPicker,
  TagsPicker,
} from '../../components/pickers.tsx';
import { ESTIMATE_TYPES, type Team } from '../../lib/types.ts';
import type { Draft } from '../taskDraft.ts';

// The new-task form's rows after the name and team, as core's draft rows.

type Set = (changes: Partial<Draft>) => void;

export const picker = { variant: 'outline' as const, className: 'w-full' };

/** Status, priority, assignee and the two dates. */
export const StateRows = ({ teamId, draft, set }: { teamId: string; draft: Draft; set: Set }) => {
  const { t } = useTranslation('operation');

  return (
    <>
      <PanelFormRow label={t('status', 'Status')} icon={IconCircleCheck}>
        <StatusPicker
          {...picker}
          teamId={teamId}
          value={draft.statusId ?? ''}
          onChange={(statusId) => set({ statusId })}
          placeholder={t('default-status', 'Default status')}
        />
      </PanelFormRow>
      <PanelFormRow label={t('priority', 'Priority')} icon={IconFlag}>
        <PriorityPicker
          {...picker}
          value={draft.priority}
          onChange={(priority) => set({ priority: priority ?? 0 })}
        />
      </PanelFormRow>
      <PanelFormRow label={t('assignee', 'Assignee')} icon={IconUser}>
        <MemberPicker
          {...picker}
          teamIds={[teamId]}
          value={draft.assigneeId}
          onChange={(assigneeId) => set({ assigneeId })}
        />
      </PanelFormRow>
      <PanelFormRow label={t('start-date', 'Start date')} icon={IconCalendar}>
        <DateField
          label={t('start-date', 'Start date')}
          {...picker}
          value={draft.startDate}
          onChange={(startDate) => set({ startDate })}
          placeholder={t('none', 'None')}
        />
      </PanelFormRow>
      <PanelFormRow label={t('due-date', 'Due date')} icon={IconCalendarDue}>
        <DateField
          label={t('due-date', 'Due date')}
          {...picker}
          value={draft.targetDate}
          onChange={(targetDate) => set({ targetDate })}
          placeholder={t('none', 'None')}
        />
      </PanelFormRow>
    </>
  );
};

/** Project, milestone, cycle, estimate and tags: where the task sits in the team's plan. */
export const PlanRows = ({
  team,
  fixedProject,
  draft,
  set,
}: {
  team: Team | undefined;
  fixedProject: boolean;
  draft: Draft;
  set: Set;
}) => {
  const { t } = useTranslation('operation');

  return (
    <>
      {team && (
        <PanelFormRow label={t('project', 'Project')} icon={IconBriefcase}>
          <ProjectPicker
            {...picker}
            disabled={fixedProject}
            teamId={team.id}
            value={draft.projectId}
            onChange={(projectId) => set({ projectId, milestoneId: null })}
          />
        </PanelFormRow>
      )}
      {draft.projectId && (
        <PanelFormRow label={t('milestone', 'Milestone')} icon={IconFlag3}>
          <MilestonePicker
            {...picker}
            projectId={draft.projectId}
            value={draft.milestoneId}
            onChange={(milestoneId) => set({ milestoneId })}
          />
        </PanelFormRow>
      )}
      {team?.cycleEnabled && (
        <PanelFormRow label={t('cycle', 'Cycle')} icon={IconRefresh}>
          <CyclePicker
            {...picker}
            teamId={team.id}
            value={draft.cycleId}
            onChange={(cycleId) => set({ cycleId })}
          />
        </PanelFormRow>
      )}
      {team && team.estimateType !== ESTIMATE_TYPES.notInUse && (
        <PanelFormRow label={t('estimate', 'Estimate')} icon={IconTriangle}>
          <EstimatePicker
            {...picker}
            team={team}
            value={draft.estimatePoint}
            onChange={(estimatePoint) => set({ estimatePoint })}
          />
        </PanelFormRow>
      )}
      <PanelFormRow label={t('tags', 'Tags')} icon={IconTags}>
        <TagsPicker {...picker} values={draft.tagIds} onChange={(tagIds) => set({ tagIds })} />
      </PanelFormRow>
    </>
  );
};

/** Who the task is for, then what it is about. */
export const AboutRows = ({
  draft,
  set,
  editorKey,
}: {
  draft: Draft;
  set: Set;
  editorKey: number;
}) => {
  const { t } = useTranslation('operation');
  const description = t('description', 'Description');

  return (
    <>
      <PanelFormRow label={t('customer', 'Customer')} icon={IconUsers}>
        <ContactPicker
          kind="customer"
          value={draft.customerId}
          onChange={(customerId) => set({ customerId })}
        />
      </PanelFormRow>
      <PanelFormRow label={t('company', 'Company')} icon={IconBuilding}>
        <ContactPicker
          kind="company"
          value={draft.companyId}
          onChange={(companyId) => set({ companyId })}
        />
      </PanelFormRow>
      <div className="flex flex-col gap-1.5 pt-2">
        <span className="flex items-center gap-1.5 text-xs font-medium text-accent-foreground">
          <IconFileText className="size-3.5" aria-hidden="true" />
          {description}
        </span>
        <Editor
          key={editorKey}
          initialContent={draft.description ?? undefined}
          onChange={(next) => set({ description: next })}
          scope="operation-task-new.description"
          label={description}
          placeholder={t(
            'task-description-hint',
            'What needs doing, and how you’ll know it’s done',
          )}
        />
      </div>
    </>
  );
};
