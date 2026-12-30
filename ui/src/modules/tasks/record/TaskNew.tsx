import { useMutation, useQuery } from '@tanstack/react-query';
import {
  Input,
  PanelFormColumns,
  PanelFormLayout,
  PanelFormMore,
  PanelFormRow,
  type TRecordDraftProps,
} from 'erxes-ui';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { ContactFormRows } from '~/components/ContactFormRows.tsx';
import { Picker } from '~/components/Picker.tsx';
import { useMutationHandlers } from '~/lib/mutations.ts';
import { orpc } from '~/orpc.ts';
import { FieldRows } from '@/fields/FieldRows.tsx';
import { applyTemplate, type Opener } from '@/tasks/taskDraft.ts';
import { useDraftState } from '@/tasks/useDraftState.ts';
import { DescriptionRow, PlanRows, picker, ProjectRows, StateRows } from './TaskDraftRows.tsx';
import { TASK_TIMELINE } from './taskRecord.ts';

/**
 * What an opener may start a task with: a list's team, project or cycle (and a board column's
 * status), a customer's or company's Tasks tab, or a task's Sub-tasks tab.
 */
const Defaults = z
  .object({
    teamId: z.string(),
    projectId: z.string(),
    projectTeamIds: z.array(z.string()),
    cycleId: z.string(),
    statusId: z.string(),
    customerId: z.string().nullable(),
    companyId: z.string().nullable(),
    milestoneId: z.string(),
    /** A list group's assignee (null for "No assignee") and priority. */
    assigneeId: z.string().nullable(),
    priority: z.number().int().min(0).max(4),
    /** A task's Sub-tasks tab: the new task goes under it. */
    parentId: z.string(),
    /** `yyyy-MM-dd`: the timeline's day a new task starts and is due on. */
    startDate: z.iso.date(),
    targetDate: z.iso.date(),
  })
  .partial();

type DraftState = ReturnType<typeof useDraftState>;

/** The team's words for what stops Save: no team to put it in, or its options didn't load. */
const useTeamError = (state: DraftState) => {
  const { t } = useTranslation('operation');

  if (state.choicesError) return t('task-options-failed', 'Task options did not load.');

  if (!state.choicesPending && !state.current) {
    return t('join-team-first', 'Join a team in Operation settings to create tasks.');
  }

  return undefined;
};

/** The team, then a template of it: where the task goes, and what it may start from. */
const TeamRows = ({
  state,
  fixedTeam,
  opener,
}: {
  state: DraftState;
  fixedTeam: boolean;
  opener: Opener;
}) => {
  const { t } = useTranslation('operation');
  const { draft, set, current } = state;
  const error = useTeamError(state);

  const templates = useQuery({
    ...orpc.templates.list.queryOptions({ input: { teamId: current } }),
    enabled: Boolean(current),
  });

  return (
    <PanelFormColumns>
      <PanelFormRow label={t('team', 'Team')} required error={error}>
        <Picker
          {...picker}
          disabled={fixedTeam}
          loading={state.choicesPending}
          label={t('team', 'Team')}
          placeholder={t('team', 'Team')}
          options={state.choices.map((team) => ({ value: team.id, label: team.name }))}
          value={current}
          onChange={(teamId) =>
            teamId &&
            set({
              teamId,
              statusId: null,
              assigneeId: null,
              projectId: opener.projectId ?? null,
              milestoneId: null,
              cycleId: null,
              estimatePoint: null,
            })
          }
        />
      </PanelFormRow>
      {(templates.data ?? []).length > 0 && (
        <PanelFormRow label={t('template', 'Template')}>
          <Picker
            {...picker}
            label={t('template', 'Template')}
            placeholder={t('use-template', 'Use a template')}
            options={(templates.data ?? []).map((template) => ({
              value: template.id,
              label: template.name,
            }))}
            value={null}
            onChange={(id) => {
              const template = templates.data?.find((candidate) => candidate.id === id);

              if (!template) return;

              set(applyTemplate(template.defaults, draft, opener));
              state.setEditorKey((key) => key + 1);
            }}
          />
        </PanelFormRow>
      )}
    </PanelFormColumns>
  );
};

/**
 * The rows a picked team unlocks: the task's state, the team's fields, then the rest of the plan
 * folded. The project or contact it was opened from stays in sight.
 */
const ChosenRows = ({ state, opener }: { state: DraftState; opener: Opener }) => {
  const { draft, set, current, selectedTeam: team } = state;
  const inProject = Boolean(opener.projectId);
  const forContact = Boolean(opener.customerId ?? opener.companyId);

  const project = team && <ProjectRows team={team} fixed={inProject} draft={draft} set={set} />;

  const contacts = <ContactFormRows draft={draft} set={set} />;

  return (
    <>
      <StateRows teamId={current} draft={draft} set={set} />
      {inProject && project}
      {forContact && contacts}
      <FieldRows
        recordType={TASK_TIMELINE}
        appliesTo={{ team: [current], project: draft.projectId ? [draft.projectId] : [] }}
        values={draft.propertiesData}
        onChange={(propertiesData) => set({ propertiesData })}
      />
      <PanelFormMore>
        {!inProject && project}
        {team && <PlanRows team={team} draft={draft} set={set} />}
        {!forContact && contacts}
      </PanelFormMore>
    </>
  );
};

/**
 * A new task in core's side panel, under its "New task" header: from a list's Add task (its team,
 * project, cycle or column), or a customer's or company's Tasks tab (that contact).
 */
export const TaskNew = ({ defaults, onCreated, onCancel }: TRecordDraftProps) => {
  const { t } = useTranslation('operation');
  const start = Defaults.safeParse(defaults).data ?? {};

  const state = useDraftState({
    ...start,
    defaultStatusId: start.statusId,
  });

  const { draft, set, current } = state;
  const [submitted, setSubmitted] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);
  const nameError = submitted && !draft.name.trim() ? t('name-needed', 'A name is needed') : '';

  const create = useMutation(
    orpc.tasks.create.mutationOptions(useMutationHandlers([orpc.tasks.key(), orpc.projects.key()])),
  );

  return (
    <form
      noValidate
      className="mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        setSubmitted(true);

        if (!draft.name.trim()) {
          nameInput.current?.focus();

          return;
        }

        if (!current) return;

        create.mutate(
          {
            ...draft,
            teamId: current,
            name: draft.name.trim(),
            statusId: draft.statusId ?? undefined,
            parentId: start.parentId,
          },
          { onSuccess: (task) => onCreated(task.id) },
        );
      }}
    >
      <PanelFormLayout
        onCancel={onCancel}
        saving={create.isPending}
        saveLabel={t('create-task', 'Create task')}
      >
        <PanelFormRow
          label={t('name', 'Name')}
          required
          htmlFor="operation-task-name"
          error={nameError || undefined}
        >
          <Input
            ref={nameInput}
            id="operation-task-name"
            aria-invalid={Boolean(nameError)}
            maxLength={500}
            value={draft.name}
            onChange={(event) => set({ name: event.target.value })}
          />
        </PanelFormRow>
        <TeamRows state={state} fixedTeam={Boolean(start.teamId)} opener={start} />
        <DescriptionRow draft={draft} set={set} editorKey={state.editorKey} />
        {current && <ChosenRows state={state} opener={start} />}
      </PanelFormLayout>
    </form>
  );
};
