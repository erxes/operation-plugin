import { useMutation } from '@tanstack/react-query';
import { Editor, Form, Input, toast } from 'erxes-ui';
import { useState } from 'react';
import { useForm, useFormContext } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { paths } from '../layout/paths.ts';
import { useMutationHandlers } from '../lib/mutations.ts';
import type { Team, Template } from '../lib/types.ts';
import { orpc } from '../orpc.ts';
import { TemplateDefaultsSection } from './TemplateDefaultsSection.tsx';
import { blankDraft, defaultsOf, draftOf, type TemplateDraft } from './templateDraft.ts';

/** Saves the draft over `template`, or as a new one whose own page then opens. */
const useSaveTemplate = (
  team: Team,
  template: Template | null,
  onSaved: (saved: Template) => void,
) => {
  const { t } = useTranslation('operation');
  const navigate = useNavigate();

  const handlers = useMutationHandlers([orpc.templates.key()], () =>
    toast({ variant: 'success', title: t('template-saved', 'Template saved') }),
  );

  const create = useMutation(orpc.templates.create.mutationOptions(handlers));
  const update = useMutation(orpc.templates.update.mutationOptions(handlers));

  const save = (draft: TemplateDraft) => {
    const name = draft.name.trim();
    const defaults = defaultsOf(draft, template?.defaults);

    if (template) {
      update.mutate({ id: template.id, name, defaults }, { onSuccess: onSaved });

      return;
    }

    create.mutate(
      { teamId: team.id, name, defaults },
      {
        onSuccess: (created) => {
          void navigate(paths.settingsTemplate(team.id, created.id), { replace: true });
        },
      },
    );
  };

  return { save, pending: create.isPending || update.isPending };
};

/** Name, task title and description; `editorKey` starts the editor again from the form. */
const TemplateTextSection = ({
  editorKey,
  templateId,
}: {
  editorKey: number;
  templateId: string;
}) => {
  const { t } = useTranslation('operation');
  const { control } = useFormContext<TemplateDraft>();

  return (
    <Form.Section title={t('template', 'Template')}>
      <Form.Field
        control={control}
        name="name"
        rules={{
          validate: (name) =>
            Boolean(name.trim()) || t('template-name-required', 'Enter a template name'),
        }}
        render={({ field }) => (
          <Form.Item>
            <Form.Label required>{t('template-name', 'Template name')}</Form.Label>
            <Form.Control>
              <Input
                {...field}
                maxLength={200}
                placeholder={t('template-name-hint', 'Bug report, Weekly review…')}
              />
            </Form.Control>
            <Form.Message />
          </Form.Item>
        )}
      />
      <Form.Field
        control={control}
        name="taskName"
        render={({ field }) => (
          <Form.Item>
            <Form.Label>{t('task-title', 'Task title')}</Form.Label>
            <Form.Control>
              <Input
                {...field}
                maxLength={500}
                placeholder={t('task-title-hint', 'Left blank, the task is named when it is made')}
              />
            </Form.Control>
          </Form.Item>
        )}
      />
      <Form.Field
        control={control}
        name="description"
        render={({ field }) => (
          <Form.Item>
            <Form.Label>{t('description', 'Description')}</Form.Label>
            <Editor
              key={editorKey}
              label={t('description', 'Description')}
              initialContent={field.value ?? undefined}
              onChange={field.onChange}
              scope={`operation-template-${templateId}`}
              className="h-auto min-h-24"
            />
          </Form.Item>
        )}
      />
    </Form.Section>
  );
};

/** The template's name and the task title, description and fields it fills in. */
export const TemplateForm = ({
  team,
  template,
  canEdit,
}: {
  team: Team;
  template: Template | null;
  canEdit: boolean;
}) => {
  const { t } = useTranslation('operation');

  const form = useForm<TemplateDraft>({
    defaultValues: template ? draftOf(template) : blankDraft,
  });

  // The editor holds its own text: Discard starts a new one from the saved description.
  const [editorKey, setEditorKey] = useState(0);
  const { save, pending } = useSaveTemplate(team, template, (saved) => form.reset(draftOf(saved)));
  const submit = form.handleSubmit(save);

  return (
    <Form {...form}>
      <form className="flex flex-col gap-4" noValidate onSubmit={(event) => void submit(event)}>
        <fieldset disabled={!canEdit} className="flex min-w-0 flex-col gap-4">
          <TemplateTextSection editorKey={editorKey} templateId={template?.id ?? 'new'} />
          <TemplateDefaultsSection team={team} />
        </fieldset>
        {canEdit && (
          <Form.SaveBar
            saving={pending}
            saveLabel={t('save-template', 'Save template')}
            onDiscard={() => {
              form.reset();
              setEditorKey((key) => key + 1);
            }}
          />
        )}
      </form>
    </Form>
  );
};
