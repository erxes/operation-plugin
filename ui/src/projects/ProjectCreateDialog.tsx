import { useMutation, useQuery } from '@tanstack/react-query';
import { Button, Dialog, Input, Label, Textarea } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { MultiPicker } from '../components/Picker.tsx';
import { DateField } from '../components/DateField.tsx';
import { MemberPicker } from '../components/MemberPicker.tsx';
import { PriorityPicker, ProjectStatusPicker } from '../components/pickers.tsx';
import { paths } from '../layout/paths.ts';
import { textOrNull } from '../lib/format.ts';
import { useMutationHandlers } from '../lib/mutations.ts';
import { STATUS_TYPES } from '../lib/types.ts';
import { orpc } from '../orpc.ts';

type Draft = {
  name: string;
  description: string;
  teamIds: string[];
  status: number;
  priority: number;
  leadId: string | null;
  startDate: Date | null;
  targetDate: Date | null;
};

const blank = (teamId?: string): Draft => ({
  name: '',
  description: '',
  teamIds: teamId ? [teamId] : [],
  status: STATUS_TYPES.backlog,
  priority: 0,
  leadId: null,
  startDate: null,
  targetDate: null,
});

type FieldsProps = { draft: Draft; set: (changes: Partial<Draft>) => void };

/** Name, summary and the teams the project belongs to. */
const ProjectBasics = ({ draft, set }: FieldsProps) => {
  const { t } = useTranslation('operation');
  const teams = useQuery(orpc.teams.list.queryOptions({ input: { mine: true } }));

  return (
    <>
      <div className="flex flex-col gap-2">
        <Label htmlFor="project-name">{t('name', 'Name')}</Label>
        <Input
          id="project-name"
          required
          maxLength={500}
          value={draft.name}
          onChange={(event) => set({ name: event.target.value })}
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="project-summary">{t('summary', 'Summary')}</Label>
        <Textarea
          id="project-summary"
          rows={3}
          value={draft.description}
          onChange={(event) => set({ description: event.target.value })}
        />
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">{t('teams', 'Teams')}</span>
        <MultiPicker
          variant="outline"
          label={t('teams', 'Teams')}
          placeholder={t('pick-teams', 'Pick at least one team')}
          values={draft.teamIds}
          onChange={(teamIds) => set({ teamIds })}
          options={(teams.data ?? []).map((team) => ({ value: team.id, label: team.name }))}
        />
      </div>
    </>
  );
};

/** Status, priority, lead and dates, as a row of pickers. */
const ProjectProperties = ({ draft, set }: FieldsProps) => {
  const { t } = useTranslation('operation');

  return (
    <div className="flex flex-wrap gap-2">
      <ProjectStatusPicker
        variant="outline"
        value={draft.status}
        onChange={(status) => set({ status })}
      />
      <PriorityPicker
        variant="outline"
        value={draft.priority}
        onChange={(priority) => set({ priority: priority ?? 0 })}
      />
      <MemberPicker
        variant="outline"
        className="max-w-48"
        label={t('lead', 'Lead')}
        none={t('no-lead', 'No lead')}
        value={draft.leadId}
        onChange={(leadId) => set({ leadId })}
      />
      <DateField
        variant="outline"
        value={draft.startDate}
        onChange={(startDate) => set({ startDate })}
        placeholder={t('start-date', 'Start date')}
      />
      <DateField
        variant="outline"
        value={draft.targetDate}
        onChange={(targetDate) => set({ targetDate })}
        placeholder={t('target-date', 'Target date')}
      />
    </div>
  );
};

export const ProjectCreateDialog = ({
  open,
  onOpenChange,
  teamId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  teamId?: string;
}) => {
  const { t } = useTranslation('operation');
  const navigate = useNavigate();
  const [draft, setDraft] = useState(() => blank(teamId));
  const set = (changes: Partial<Draft>) => setDraft((before) => ({ ...before, ...changes }));

  const close = () => {
    onOpenChange(false);
    setDraft(blank(teamId));
  };

  const create = useMutation(
    orpc.projects.create.mutationOptions(useMutationHandlers([orpc.projects.key()])),
  );

  const ready = draft.name.trim() && draft.teamIds.length > 0;

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(true) : close())}>
      <Dialog.Content className="max-w-lg">
        <Dialog.Header>
          <Dialog.Title>{t('new-project', 'New project')}</Dialog.Title>
          <Dialog.Description>
            {t('new-project-hint', 'A project groups tasks from one or more teams.')}
          </Dialog.Description>
        </Dialog.Header>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();

            if (!ready) return;
            create.mutate(
              {
                ...draft,
                name: draft.name.trim(),
                description: textOrNull(draft.description),
              },
              {
                onSuccess: (project) => {
                  close();
                  void navigate(paths.project(project.id));
                },
              },
            );
          }}
        >
          <ProjectBasics draft={draft} set={set} />
          <ProjectProperties draft={draft} set={set} />
          <Dialog.Footer>
            <Button type="button" variant="ghost" onClick={close}>
              {t('cancel', 'Cancel')}
            </Button>
            <Button type="submit" disabled={!ready || create.isPending}>
              {t('create-project', 'Create project')}
            </Button>
          </Dialog.Footer>
        </form>
      </Dialog.Content>
    </Dialog>
  );
};
