import { useMutation } from '@tanstack/react-query';
import { Button, Dialog, Editor, Input, Label, toast } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DateField } from '../components/DateField.tsx';
import { MemberPicker } from '../components/MemberPicker.tsx';
import {
  EstimatePicker,
  MilestonePicker,
  PriorityPicker,
  ProjectPicker,
  StatusPicker,
  TagsPicker,
} from '../components/pickers.tsx';
import { PropertyRow } from '../components/PropertyRow.tsx';
import { useMutationHandlers } from '../lib/mutations.ts';
import { ESTIMATE_TYPES, type Team, type Template } from '../lib/types.ts';
import { orpc } from '../orpc.ts';
import { blankDraft, defaultsOf, draftOf, type TemplateDraft } from './templateDraft.ts';

const cssVariables: Record<`--${string}`, string> = { '--available-height': '90dvh' };

type Set = (changes: Partial<TemplateDraft>) => void;

/** Every default a template sets, as property rows. */
const DefaultsFields = ({ team, draft, set }: { team: Team; draft: TemplateDraft; set: Set }) => {
  const { t } = useTranslation('operation');

  return (
    <div className="flex flex-col gap-1.5">
      <PropertyRow label={t('status', 'Status')}>
        <StatusPicker
          variant="ghost"
          teamId={team.id}
          value={draft.statusId ?? ''}
          placeholder={t('team-default', 'Team default')}
          onChange={(statusId) => set({ statusId })}
        />
      </PropertyRow>
      <PropertyRow label={t('priority', 'Priority')}>
        <PriorityPicker
          variant="ghost"
          value={draft.priority}
          onChange={(priority) => set({ priority: priority ?? 0 })}
        />
      </PropertyRow>
      <PropertyRow label={t('assignee', 'Assignee')}>
        <MemberPicker
          variant="ghost"
          teamIds={[team.id]}
          value={draft.assigneeId}
          onChange={(assigneeId) => set({ assigneeId })}
        />
      </PropertyRow>
      {team.estimateType !== ESTIMATE_TYPES.notInUse && (
        <PropertyRow label={t('estimate', 'Estimate')}>
          <EstimatePicker
            variant="ghost"
            team={team}
            value={draft.estimatePoint}
            onChange={(estimatePoint) => set({ estimatePoint })}
          />
        </PropertyRow>
      )}
      <PropertyRow label={t('tags', 'Tags')}>
        <TagsPicker variant="ghost" values={draft.tagIds} onChange={(tagIds) => set({ tagIds })} />
      </PropertyRow>
      <PropertyRow label={t('project', 'Project')}>
        <ProjectPicker
          variant="ghost"
          teamId={team.id}
          value={draft.projectId}
          onChange={(projectId) => set({ projectId, milestoneId: null })}
        />
      </PropertyRow>
      {draft.projectId && (
        <PropertyRow label={t('milestone', 'Milestone')}>
          <MilestonePicker
            variant="ghost"
            projectId={draft.projectId}
            value={draft.milestoneId}
            onChange={(milestoneId) => set({ milestoneId })}
          />
        </PropertyRow>
      )}
      <PropertyRow label={t('start-date', 'Start date')}>
        <DateField
          value={draft.startDate}
          onChange={(startDate) => set({ startDate })}
          placeholder={t('none', 'None')}
        />
      </PropertyRow>
      <PropertyRow label={t('target-date', 'Target date')}>
        <DateField
          value={draft.targetDate}
          onChange={(targetDate) => set({ targetDate })}
          placeholder={t('none', 'None')}
        />
      </PropertyRow>
    </div>
  );
};

/** Saves the draft as a new template, or over `template`. */
const useSaveTemplate = (team: Team, template: Template | null, onSaved: () => void) => {
  const { t } = useTranslation('operation');
  const handlers = useMutationHandlers([orpc.templates.key()], onSaved);
  const create = useMutation(orpc.templates.create.mutationOptions(handlers));
  const update = useMutation(orpc.templates.update.mutationOptions(handlers));

  const save = (draft: TemplateDraft) => {
    const name = draft.name.trim();
    const defaults = defaultsOf(draft, template?.defaults);
    const done = { onSuccess: () => toast({ title: t('template-saved', 'Template saved') }) };

    if (template) update.mutate({ id: template.id, name, defaults }, done);
    else create.mutate({ teamId: team.id, name, defaults }, done);
  };

  return { save, pending: create.isPending || update.isPending };
};

/** Creates a template, or edits `template`: its name and every default it sets. */
export const TemplateDialog = ({
  team,
  template,
  open,
  onOpenChange,
}: {
  team: Team;
  template: Template | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) => {
  const { t } = useTranslation('operation');
  const [draft, setDraft] = useState(() => (template ? draftOf(template) : blankDraft));
  const set: Set = (changes) => setDraft((before) => ({ ...before, ...changes }));
  const { save, pending } = useSaveTemplate(team, template, () => onOpenChange(false));
  const title = template ? t('edit-template', 'Edit template') : t('new-template', 'New template');

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <Dialog.Content
        className="max-h-(--available-height) max-w-2xl overflow-y-auto hide-scroll"
        style={cssVariables}
      >
        <Dialog.Header>
          <Dialog.Title>{title}</Dialog.Title>
          <Dialog.Description>
            {t('template-hint', 'New tasks from this template start with what you set here.')}
          </Dialog.Description>
        </Dialog.Header>
        <form
          aria-label={title}
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();

            if (draft.name.trim()) save(draft);
          }}
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor="template-name">{t('template-name', 'Template name')}</Label>
            <Input
              id="template-name"
              required
              maxLength={200}
              placeholder={t('template-name-hint', 'Bug report, Weekly review…')}
              value={draft.name}
              onChange={(event) => set({ name: event.target.value })}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="template-task-name">{t('task-title', 'Task title')}</Label>
            <Input
              id="template-task-name"
              maxLength={500}
              placeholder={t('task-title-hint', 'Left blank, the task is named when it is made')}
              value={draft.taskName}
              onChange={(event) => set({ taskName: event.target.value })}
            />
          </div>
          <div className="rounded-md border p-2 text-sm">
            <Editor
              initialContent={draft.description ?? undefined}
              onChange={(description) => set({ description })}
              scope={`operation-template-${template?.id ?? 'new'}`}
              className="h-auto min-h-24"
            />
          </div>
          <DefaultsFields team={team} draft={draft} set={set} />
          <Dialog.Footer>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              {t('cancel', 'Cancel')}
            </Button>
            <Button type="submit" disabled={!draft.name.trim() || pending}>
              {t('save-template', 'Save template')}
            </Button>
          </Dialog.Footer>
        </form>
      </Dialog.Content>
    </Dialog>
  );
};
