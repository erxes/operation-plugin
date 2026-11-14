import { Select } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { DateField } from '../components/DateField.tsx';
import { MemberPicker } from '../components/MemberPicker.tsx';
import {
  CyclePicker,
  EstimatePicker,
  MilestonePicker,
  PriorityPicker,
  ProjectPicker,
  StatusPicker,
  TagsPicker,
} from '../components/pickers.tsx';
import { ESTIMATE_TYPES, type Team, type Template } from '../lib/types.ts';
import type { useTaskDraft } from './useTaskDraft.ts';
import type { Draft } from './taskDraft.ts';

/** The team a new task goes to, when the page doesn't fix it. */
const TeamSelect = ({
  value,
  choices,
  onChange,
}: {
  value: string;
  choices: Pick<Team, 'id' | 'name'>[];
  onChange: (teamId: string) => void;
}) => {
  const { t } = useTranslation('operation');

  return (
    <Select value={value} onValueChange={onChange}>
      <Select.Trigger className="h-8 w-auto" aria-label={t('team', 'Team')}>
        <Select.Value placeholder={t('team', 'Team')} />
      </Select.Trigger>
      <Select.Content>
        {choices.map((team) => (
          <Select.Item key={team.id} value={team.id}>
            {team.name}
          </Select.Item>
        ))}
      </Select.Content>
    </Select>
  );
};

/** Status, priority, assignee, project and due date of a new task in `teamId`. */
const DraftPickers = ({
  teamId,
  projectId,
  draft,
  set,
}: {
  teamId: string;
  /** Set when the page fixes the project, so its picker is hidden. */
  projectId?: string;
  draft: Draft;
  set: (changes: Partial<Draft>) => void;
}) => {
  const { t } = useTranslation('operation');

  return (
    <>
      <StatusPicker
        variant="outline"
        className="w-auto"
        teamId={teamId}
        value={draft.statusId ?? ''}
        onChange={(statusId) => set({ statusId })}
        placeholder={t('default-status', 'Default status')}
      />
      <PriorityPicker
        variant="outline"
        className="w-auto"
        value={draft.priority}
        onChange={(priority) => set({ priority: priority ?? 0 })}
      />
      <MemberPicker
        variant="outline"
        className="w-auto max-w-48"
        teamIds={[teamId]}
        value={draft.assigneeId}
        onChange={(assigneeId) => set({ assigneeId })}
      />
      {!projectId && (
        <ProjectPicker
          variant="outline"
          className="w-auto max-w-48"
          teamId={teamId}
          value={draft.projectId}
          onChange={(next) => set({ projectId: next, milestoneId: null })}
        />
      )}
      {draft.projectId && (
        <MilestonePicker
          variant="outline"
          className="w-auto max-w-48"
          projectId={draft.projectId}
          value={draft.milestoneId}
          onChange={(milestoneId) => set({ milestoneId })}
        />
      )}
      {/* Labelled beside the field, so a picked date still says which it is and the row keeps one line. */}
      <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {t('start', 'Start')}
        <span className="w-36">
          <DateField
            variant="outline"
            value={draft.startDate}
            onChange={(startDate) => set({ startDate })}
            placeholder={t('start-date', 'Start date')}
          />
        </span>
      </label>
      <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {t('due', 'Due')}
        <span className="w-36">
          <DateField
            variant="outline"
            value={draft.targetDate}
            onChange={(targetDate) => set({ targetDate })}
            placeholder={t('due-date', 'Due date')}
          />
        </span>
      </label>
    </>
  );
};

/** Fills the draft from one of the team's templates. */
const TemplateSelect = ({
  templates,
  onPick,
}: {
  templates: Pick<Template, 'id' | 'name'>[];
  onPick: (id: string) => void;
}) => {
  const { t } = useTranslation('operation');

  return (
    <Select onValueChange={onPick}>
      <Select.Trigger className="h-8 w-auto" aria-label={t('template', 'Template')}>
        <Select.Value placeholder={t('use-template', 'Use a template')} />
      </Select.Trigger>
      <Select.Content>
        {templates.map((template) => (
          <Select.Item key={template.id} value={template.id}>
            {template.name}
          </Select.Item>
        ))}
      </Select.Content>
    </Select>
  );
};

/** The row under the description: team, the pickers once a team is known, and templates. */
export const DraftOptions = ({
  form: { draft, set, current, choices, templates, applyTemplate, selectedTeam },
  teamId,
  projectId,
}: {
  form: ReturnType<typeof useTaskDraft>;
  /** Set when the page fixes the team, so its select is hidden. */
  teamId?: string;
  projectId?: string;
}) => (
  <div className="flex flex-wrap gap-2">
    {!teamId && (
      <TeamSelect
        value={current}
        choices={choices}
        onChange={(next) =>
          set({
            teamId: next,
            statusId: null,
            assigneeId: null,
            projectId: projectId ?? null,
            milestoneId: null,
            cycleId: null,
            estimatePoint: null,
          })
        }
      />
    )}
    {current && <DraftPickers teamId={current} projectId={projectId} draft={draft} set={set} />}
    {selectedTeam?.cycleEnabled && (
      <CyclePicker
        variant="outline"
        className="w-auto max-w-48"
        teamId={current}
        value={draft.cycleId}
        onChange={(cycleId) => set({ cycleId })}
      />
    )}
    {selectedTeam && selectedTeam.estimateType !== ESTIMATE_TYPES.notInUse && (
      <EstimatePicker
        variant="outline"
        className="w-auto"
        team={selectedTeam}
        value={draft.estimatePoint}
        onChange={(estimatePoint) => set({ estimatePoint })}
      />
    )}
    <TagsPicker
      variant="outline"
      className="w-auto max-w-48"
      values={draft.tagIds}
      onChange={(tagIds) => set({ tagIds })}
    />
    {templates.length > 0 && <TemplateSelect templates={templates} onPick={applyTemplate} />}
  </div>
);
