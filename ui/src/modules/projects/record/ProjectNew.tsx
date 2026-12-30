import { useMutation, useQuery } from '@tanstack/react-query';
import {
  Input,
  PanelFormLayout,
  PanelFormMore,
  PanelFormRow,
  type TRecordDraftProps,
} from 'erxes-ui';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { ContactFormRows } from '~/components/ContactFormRows.tsx';
import { MultiPicker } from '~/components/Picker.tsx';
import { useMutationHandlers } from '~/lib/mutations.ts';
import { orpc } from '~/orpc.ts';
import { FieldRows } from '@/fields/FieldRows.tsx';
import { picker } from '@/tasks/record/TaskDraftRows.tsx';
import {
  blankProject,
  DescriptionRow,
  type ProjectDraft,
  RestRows,
  StateRows,
} from './ProjectDraftRows.tsx';
import { PROJECT_TIMELINE } from './projectRecord.ts';

/** What an opener may start a project with: a team's list, or a customer's or company's tab. */
const Defaults = z
  .object({
    teamId: z.string(),
    customerId: z.string().nullable(),
    companyId: z.string().nullable(),
  })
  .partial();

/** The teams the project belongs to: at least one, from the member's own. */
const TeamsRow = ({
  draft,
  set,
  error,
}: {
  draft: ProjectDraft;
  set: (changes: Partial<ProjectDraft>) => void;
  error: string;
}) => {
  const { t } = useTranslation('operation');
  const teams = useQuery(orpc.teams.list.queryOptions({ input: { mine: true } }));

  const noTeam =
    teams.data?.length === 0
      ? t('join-team-first-project', 'Join a team in Operation settings to create projects.')
      : '';

  return (
    <PanelFormRow
      label={t('teams', 'Teams')}
      required
      error={(teams.error?.message ?? noTeam) || error || undefined}
    >
      <MultiPicker
        {...picker}
        loading={teams.isPending}
        label={t('teams', 'Teams')}
        placeholder={t('pick-teams', 'Pick at least one team')}
        values={draft.teamIds}
        onChange={(teamIds) => set({ teamIds })}
        options={(teams.data ?? []).map((team) => ({ value: team.id, label: team.name }))}
      />
    </PanelFormRow>
  );
};

/**
 * A new project in core's side panel, under its "New project" header: from a projects list's
 * New project (its team), or a customer's or company's Projects tab (that contact).
 */
export const ProjectNew = ({ defaults, onCreated, onCancel }: TRecordDraftProps) => {
  const { t } = useTranslation('operation');
  const start = Defaults.safeParse(defaults).data ?? {};
  const forContact = Boolean(start.customerId ?? start.companyId);
  const [draft, setDraft] = useState(() => blankProject(start));
  const set = (changes: Partial<ProjectDraft>) => setDraft((before) => ({ ...before, ...changes }));
  const [submitted, setSubmitted] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);
  const nameError = submitted && !draft.name.trim() ? t('name-needed', 'A name is needed') : '';

  const teamsError =
    submitted && draft.teamIds.length === 0 ? t('pick-teams', 'Pick at least one team') : '';

  const create = useMutation(
    orpc.projects.create.mutationOptions(useMutationHandlers([orpc.projects.key()])),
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

        if (draft.teamIds.length === 0) return;

        create.mutate(
          { ...draft, name: draft.name.trim() },
          { onSuccess: (project) => onCreated(project.id) },
        );
      }}
    >
      <PanelFormLayout
        onCancel={onCancel}
        saving={create.isPending}
        saveLabel={t('create-project', 'Create project')}
      >
        <PanelFormRow
          label={t('name', 'Name')}
          required
          htmlFor="operation-project-name"
          error={nameError || undefined}
        >
          <Input
            ref={nameInput}
            id="operation-project-name"
            aria-invalid={Boolean(nameError)}
            maxLength={500}
            value={draft.name}
            onChange={(event) => set({ name: event.target.value })}
          />
        </PanelFormRow>
        <TeamsRow draft={draft} set={set} error={teamsError} />
        <DescriptionRow set={set} />
        <StateRows draft={draft} set={set} />
        {forContact && <ContactFormRows draft={draft} set={set} />}
        {draft.teamIds.length > 0 && (
          <FieldRows
            recordType={PROJECT_TIMELINE}
            appliesTo={{ team: draft.teamIds }}
            values={draft.propertiesData}
            onChange={(propertiesData) => set({ propertiesData })}
          />
        )}
        <PanelFormMore>
          <RestRows draft={draft} set={set} />
          {!forContact && <ContactFormRows draft={draft} set={set} />}
        </PanelFormMore>
      </PanelFormLayout>
    </form>
  );
};
