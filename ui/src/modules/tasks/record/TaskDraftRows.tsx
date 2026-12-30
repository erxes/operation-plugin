import { DateField, Editor, PanelFormColumns, PanelFormRow } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { MemberPicker } from '~/components/MemberPicker.tsx';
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
import { ESTIMATE_TYPES, type Team } from '~/lib/types.ts';
import type { Draft } from '@/tasks/taskDraft.ts';

// The new-task form's rows after the name and team, as core's draft rows.

type Set = (changes: Partial<Draft>) => void;

type RowsProps = { draft: Draft; set: Set };

export const picker = { variant: 'outline' as const, className: 'w-full' };

/** What the task is about. `editorKey` starts the editor again with a template's text. */
export const DescriptionRow = ({
  draft,
  set,
  editorKey,
}: RowsProps & {
  editorKey: number;
}) => {
  const { t } = useTranslation('operation');
  const description = t('description', 'Description');

  return (
    <PanelFormRow label={description}>
      <Editor
        key={editorKey}
        initialContent={draft.description ?? undefined}
        onChange={(next) => set({ description: next })}
        scope="operation-task-new.description"
        label={description}
        placeholder={t('task-description-hint', 'What needs doing, and how you’ll know it’s done')}
      />
    </PanelFormRow>
  );
};

/** Status, priority, assignee and due date: what most tasks are given. */
export const StateRows = ({ teamId, draft, set }: RowsProps & { teamId: string }) => {
  const { t } = useTranslation('operation');

  return (
    <>
      <PanelFormColumns>
        <PanelFormRow label={t('status', 'Status')}>
          <StatusPicker
            {...picker}
            teamId={teamId}
            value={draft.statusId ?? ''}
            onChange={(statusId) => set({ statusId })}
            placeholder={t('default-status', 'Default status')}
          />
        </PanelFormRow>
        <PanelFormRow label={t('priority', 'Priority')}>
          <PriorityPicker
            {...picker}
            value={draft.priority}
            onChange={(priority) => set({ priority: priority ?? 0 })}
          />
        </PanelFormRow>
      </PanelFormColumns>
      <PanelFormColumns>
        <PanelFormRow label={t('assignee', 'Assignee')}>
          <MemberPicker
            {...picker}
            teamIds={[teamId]}
            value={draft.assigneeId}
            onChange={(assigneeId) => set({ assigneeId })}
          />
        </PanelFormRow>
        <PanelFormRow label={t('due-date', 'Due date')}>
          <DateField
            aria-label={t('due-date', 'Due date')}
            value={isoDayOf(draft.targetDate)}
            onSave={(day) => set({ targetDate: fromIsoDay(day) })}
            placeholder={t('none', 'None')}
          />
        </PanelFormRow>
      </PanelFormColumns>
    </>
  );
};

/** The project and, once it is picked, its milestone. */
export const ProjectRows = ({
  team,
  fixed,
  draft,
  set,
}: RowsProps & { team: Team; fixed: boolean }) => {
  const { t } = useTranslation('operation');

  return (
    <PanelFormColumns>
      <PanelFormRow label={t('project', 'Project')}>
        <ProjectPicker
          {...picker}
          disabled={fixed}
          teamId={team.id}
          value={draft.projectId}
          onChange={(projectId) => set({ projectId, milestoneId: null })}
        />
      </PanelFormRow>
      {draft.projectId && (
        <PanelFormRow label={t('milestone', 'Milestone')}>
          <MilestonePicker
            {...picker}
            projectId={draft.projectId}
            value={draft.milestoneId}
            onChange={(milestoneId) => set({ milestoneId })}
          />
        </PanelFormRow>
      )}
    </PanelFormColumns>
  );
};

/** Start date, estimate, cycle and tags: the rest of the plan. */
export const PlanRows = ({ team, draft, set }: RowsProps & { team: Team }) => {
  const { t } = useTranslation('operation');

  return (
    <>
      <PanelFormColumns>
        <PanelFormRow label={t('start-date', 'Start date')}>
          <DateField
            aria-label={t('start-date', 'Start date')}
            value={isoDayOf(draft.startDate)}
            onSave={(day) => set({ startDate: fromIsoDay(day) })}
            placeholder={t('none', 'None')}
          />
        </PanelFormRow>
        {team.estimateType !== ESTIMATE_TYPES.notInUse && (
          <PanelFormRow label={t('estimate', 'Estimate')}>
            <EstimatePicker
              {...picker}
              team={team}
              value={draft.estimatePoint}
              onChange={(estimatePoint) => set({ estimatePoint })}
            />
          </PanelFormRow>
        )}
      </PanelFormColumns>
      {team.cycleEnabled && (
        <PanelFormRow label={t('cycle', 'Cycle')}>
          <CyclePicker
            {...picker}
            teamId={team.id}
            value={draft.cycleId}
            onChange={(cycleId) => set({ cycleId })}
          />
        </PanelFormRow>
      )}
      <PanelFormRow label={t('tags', 'Tags')}>
        <TagsPicker {...picker} values={draft.tagIds} onChange={(tagIds) => set({ tagIds })} />
      </PanelFormRow>
    </>
  );
};
