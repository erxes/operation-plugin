import { IconTemplate, IconTrash } from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Button, Input, useConfirm } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MemberPicker, PriorityPicker, StatusPicker } from '../components/pickers.tsx';
import { useMe } from '../lib/me.ts';
import { useMutationHandlers } from '../lib/mutations.ts';
import { orpc } from '../orpc.ts';

type Defaults = { priority: number; statusId: string | null; assigneeId: string | null };

const blank: Defaults = { priority: 0, statusId: null, assigneeId: null };

/** Saved defaults for new tasks; "New task" offers them. */
export const TemplatesSection = ({ teamId }: { teamId: string }) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const { confirm } = useConfirm();
  const templates = useQuery(orpc.templates.list.queryOptions({ input: { teamId } }));
  const [name, setName] = useState('');
  const [defaults, setDefaults] = useState<Defaults>(blank);
  const keys = [orpc.templates.key()];
  const create = useMutation(
    orpc.templates.create.mutationOptions(
      useMutationHandlers(keys, () => {
        setName('');
        setDefaults(blank);
      }),
    ),
  );
  const remove = useMutation(orpc.templates.remove.mutationOptions(useMutationHandlers(keys)));

  return (
    <div className="flex flex-col gap-4">
      {me.can('task.create') && (
        <form
          className="flex flex-col gap-3 rounded-lg border p-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!name.trim()) return;
            create.mutate({
              teamId,
              name: name.trim(),
              defaults: {
                priority: defaults.priority,
                ...(defaults.statusId ? { statusId: defaults.statusId } : {}),
                ...(defaults.assigneeId ? { assigneeId: defaults.assigneeId } : {}),
              },
            });
          }}
        >
          <h2 className="text-sm font-semibold">{t('new-template', 'New template')}</h2>
          <Input
            aria-label={t('template-name', 'Template name')}
            placeholder={t('template-name-hint', 'Bug report, Weekly review…')}
            className="h-8"
            maxLength={200}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <div className="flex flex-wrap gap-2">
            <StatusPicker
              variant="outline"
              teamId={teamId}
              value={defaults.statusId ?? ''}
              placeholder={t('default-status', 'Default status')}
              onChange={(statusId) => setDefaults((before) => ({ ...before, statusId }))}
            />
            <PriorityPicker
              variant="outline"
              value={defaults.priority}
              onChange={(priority) =>
                setDefaults((before) => ({ ...before, priority: priority ?? 0 }))
              }
            />
            <MemberPicker
              variant="outline"
              className="max-w-48"
              teamIds={[teamId]}
              value={defaults.assigneeId}
              onChange={(assigneeId) => setDefaults((before) => ({ ...before, assigneeId }))}
            />
          </div>
          <Button
            type="submit"
            size="sm"
            className="self-start"
            disabled={!name.trim() || create.isPending}
          >
            {t('save-template', 'Save template')}
          </Button>
        </form>
      )}
      {templates.data?.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t('no-templates', 'No templates. Save the fields your team fills in most often.')}
        </p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {templates.data?.map((template) => (
            <li key={template.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
              <IconTemplate className="size-4 text-muted-foreground" aria-hidden />
              <span className="min-w-0 flex-1 truncate">{template.name}</span>
              {me.can('task.remove') && (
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
          ))}
        </ul>
      )}
    </div>
  );
};
