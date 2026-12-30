import { useMutation, useQuery } from '@tanstack/react-query';
import {
  Editor,
  Input,
  PanelFormLayout,
  PanelFormMore,
  PanelFormRow,
  type TRecordDraftProps,
  useOpenRecord,
} from 'erxes-ui';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { ContactFormRows } from '~/components/ContactFormRows.tsx';
import { Picker } from '~/components/Picker.tsx';
import { PriorityPicker, TagsPicker } from '~/components/pickers.tsx';
import { textOrNull } from '~/lib/format.ts';
import { useMutationHandlers } from '~/lib/mutations.ts';
import { orpc } from '~/orpc.ts';
import { TASK_TYPE } from '@/tasks/record/taskRecord.ts';

/** What an opener may start a request with: the triage page's team, or a contact. */
const Defaults = z
  .object({
    teamId: z.string(),
    customerId: z.string().nullable(),
    companyId: z.string().nullable(),
  })
  .partial();

const picker = { variant: 'outline' as const, className: 'w-full' };

type Draft = {
  name: string;
  priority: number;
  tagIds: string[];
  customerId: string | null;
  companyId: string | null;
  description: string | null;
};

/** The teams that take requests: where a new one may go. */
const useTriageTeams = () => {
  const teams = useQuery(orpc.teams.list.queryOptions({ input: {} }));

  return {
    teams: (teams.data ?? []).filter((team) => team.triageEnabled),
    pending: teams.isPending,
  };
};

/** What is asked for, then its priority; tags and contacts folded, but for the contact it is from. */
const AboutRows = ({
  draft,
  set,
  forContact,
}: {
  draft: Draft;
  set: (changes: Partial<Draft>) => void;
  forContact: boolean;
}) => {
  const { t } = useTranslation('operation');
  const description = t('description', 'Description');

  return (
    <>
      <PanelFormRow label={description}>
        <Editor
          onChange={(next) => set({ description: textOrNull(next) })}
          scope="operation-triage-new.description"
          label={description}
          placeholder={t(
            'triage-description-hint',
            'What happened, what you expected, and how to see it again',
          )}
        />
      </PanelFormRow>
      <PanelFormRow label={t('priority', 'Priority')}>
        <PriorityPicker
          {...picker}
          value={draft.priority}
          onChange={(priority) => set({ priority: priority ?? 0 })}
        />
      </PanelFormRow>
      {forContact && <ContactFormRows draft={draft} set={set} />}
      <PanelFormMore>
        <PanelFormRow label={t('tags', 'Tags')}>
          <TagsPicker {...picker} values={draft.tagIds} onChange={(tagIds) => set({ tagIds })} />
        </PanelFormRow>
        {!forContact && <ContactFormRows draft={draft} set={set} />}
      </PanelFormMore>
    </>
  );
};

/** The team: fixed when a team's triage page opened the draft, else the first that takes requests. */
const useDraftTeam = (fixed: string | undefined) => {
  const { t } = useTranslation('operation');
  const { teams, pending } = useTriageTeams();
  const [picked, setPicked] = useState(fixed ?? null);
  const teamId = picked ?? teams[0]?.id ?? null;

  const row = (
    <PanelFormRow
      label={t('team', 'Team')}
      required
      error={
        !pending && !teamId
          ? t('triage-team-needed', 'Turn triage on for a team in its settings first.')
          : undefined
      }
    >
      <Picker
        {...picker}
        disabled={Boolean(fixed)}
        loading={pending}
        label={t('team', 'Team')}
        placeholder={t('team', 'Team')}
        options={teams.map((team) => ({ value: team.id, label: team.name }))}
        value={teamId}
        onChange={(id) => id && setPicked(id)}
      />
    </PanelFormRow>
  );

  return { teamId, row };
};

/**
 * A new request in core's side panel, under its "New request" header: a task numbered with the
 * team's, waiting in its Triage status for the team to accept or decline, and its other members
 * are told. Once sent it opens as that task.
 */
export const RequestNew = ({ defaults, onCancel }: TRecordDraftProps) => {
  const { t } = useTranslation('operation');
  const { open } = useOpenRecord();
  const start = Defaults.safeParse(defaults).data ?? {};
  const { teamId, row: teamRow } = useDraftTeam(start.teamId);
  const [submitted, setSubmitted] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);

  const [draft, setDraft] = useState<Draft>({
    name: '',
    priority: 0,
    tagIds: [],
    customerId: start.customerId ?? null,
    companyId: start.companyId ?? null,
    description: null,
  });

  const set = (changes: Partial<Draft>) => setDraft((before) => ({ ...before, ...changes }));
  const nameError = submitted && !draft.name.trim() ? t('name-needed', 'A name is needed') : '';

  const create = useMutation(
    orpc.tasks.request.mutationOptions(useMutationHandlers([orpc.tasks.key()])),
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

        if (!teamId) return;

        create.mutate(
          { ...draft, teamId, name: draft.name.trim() },
          {
            onSuccess: (task) => {
              onCancel();
              open({ contentType: TASK_TYPE, contentId: task.id });
            },
          },
        );
      }}
    >
      <PanelFormLayout
        onCancel={onCancel}
        saving={create.isPending}
        saveLabel={t('submit-request', 'Submit request')}
      >
        <PanelFormRow
          label={t('name', 'Name')}
          required
          htmlFor="operation-triage-name"
          error={nameError || undefined}
        >
          <Input
            ref={nameInput}
            id="operation-triage-name"
            aria-invalid={Boolean(nameError)}
            maxLength={500}
            placeholder={t('request-name-placeholder', 'What is needed')}
            value={draft.name}
            onChange={(event) => set({ name: event.target.value })}
          />
        </PanelFormRow>
        {teamRow}
        <AboutRows
          draft={draft}
          set={set}
          forContact={Boolean(start.customerId ?? start.companyId)}
        />
      </PanelFormLayout>
    </form>
  );
};
