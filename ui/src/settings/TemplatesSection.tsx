import { IconPencil, IconPlus, IconTemplate, IconTrash } from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Button, Skeleton, toast, useConfirm } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PriorityIcon } from '../components/icons.tsx';
import { EmptyState, ErrorState } from '../components/States.tsx';
import { useMe } from '../lib/me.ts';
import { useMutationHandlers } from '../lib/mutations.ts';
import type { Team, Template } from '../lib/types.ts';
import { orpc } from '../orpc.ts';
import { TemplateDialog } from './TemplateDialog.tsx';
import { draftOf } from './templateDraft.ts';

/** A template's name, the task title it sets and its priority, with Edit and Delete. */
const TemplateRow = ({
  template,
  canEdit,
  canRemove,
  onEdit,
}: {
  template: Template;
  canEdit: boolean;
  canRemove: boolean;
  onEdit: () => void;
}) => {
  const { t } = useTranslation('operation');
  const { confirm } = useConfirm();
  const draft = draftOf(template);

  const remove = useMutation(
    orpc.templates.remove.mutationOptions(
      useMutationHandlers([orpc.templates.key()], () =>
        toast({ title: t('template-deleted', 'Template deleted') }),
      ),
    ),
  );

  return (
    <li className="flex items-center gap-3 px-4 py-2.5 text-sm">
      <IconTemplate className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{template.name}</span>
        {draft.taskName && (
          <span className="block truncate text-xs text-muted-foreground">{draft.taskName}</span>
        )}
      </span>
      {draft.priority > 0 && <PriorityIcon priority={draft.priority} />}
      {canEdit && (
        <Button
          variant="ghost"
          size="icon"
          className="size-8"
          aria-label={t('edit-template-named', 'Edit {{name}}', { name: template.name })}
          onClick={onEdit}
        >
          <IconPencil className="size-4" />
        </Button>
      )}
      {canRemove && (
        <Button
          variant="ghost"
          size="icon"
          className="size-8"
          aria-label={t('delete-template', 'Delete {{name}}', { name: template.name })}
          onClick={() =>
            void confirm({
              message: t('delete-template-confirm', 'Delete the {{name}} template?', {
                name: template.name,
              }),
            }).then(() => remove.mutate({ id: template.id }))
          }
        >
          <IconTrash className="size-4" />
        </Button>
      )}
    </li>
  );
};

/** Saved defaults for new tasks; "New task" offers them. */
export const TemplatesSection = ({ team }: { team: Team }) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const templates = useQuery(orpc.templates.list.queryOptions({ input: { teamId: team.id } }));
  // null: closed; 'new': a new one; otherwise the template being edited.
  const [editing, setEditing] = useState<Template | 'new' | null>(null);

  const newTemplate = me.can('task.create') && (
    <Button variant="outline" onClick={() => setEditing('new')}>
      <IconPlus />
      {t('new-template', 'New template')}
    </Button>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {t('templates-hint', 'Saved fields for new tasks. Pick one in “New task”.')}
        </p>
        {Boolean(templates.data?.length) && newTemplate}
      </div>
      {templates.error ? (
        <ErrorState error={templates.error} retry={() => void templates.refetch()} />
      ) : !templates.data ? (
        <Skeleton className="h-24 w-full" />
      ) : templates.data.length === 0 ? (
        <EmptyState
          icon={<IconTemplate />}
          title={t('no-templates-title', 'No templates yet')}
          description={t('no-templates', 'Save the fields your team fills in most often.')}
          action={newTemplate}
        />
      ) : (
        <ul className="divide-y rounded-lg border">
          {templates.data.map((template) => (
            <TemplateRow
              key={template.id}
              template={template}
              canEdit={me.can('task.update')}
              canRemove={me.can('task.remove')}
              onEdit={() => setEditing(template)}
            />
          ))}
        </ul>
      )}
      {editing && (
        <TemplateDialog
          key={editing === 'new' ? 'new' : editing.id}
          team={team}
          template={editing === 'new' ? null : editing}
          open
          onOpenChange={(open) => !open && setEditing(null)}
        />
      )}
    </div>
  );
};
