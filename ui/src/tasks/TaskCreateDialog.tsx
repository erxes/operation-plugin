import { Button, Dialog, Editor } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { DraftOptions } from './TaskDraftFields.tsx';
import { useTaskDraft } from './useTaskDraft.ts';

/**
 * A new task. `teamId`, `projectId` and `cycleId` come from the page it was
 * opened on; a team's template fills in its defaults.
 */
export const TaskCreateDialog = ({
  open,
  onOpenChange,
  teamId,
  projectId,
  projectTeamIds,
  cycleId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  teamId?: string;
  projectId?: string;
  /** In a project: only its teams can take the task. */
  projectTeamIds?: string[];
  cycleId?: string;
}) => {
  const { t } = useTranslation('operation');
  const form = useTaskDraft({ teamId, projectId, projectTeamIds, cycleId, onOpenChange });
  const { draft, set } = form;

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(true) : form.close())}>
      <Dialog.Content className="max-w-2xl">
        <Dialog.Header>
          <Dialog.Title>{t('new-task', 'New task')}</Dialog.Title>
          <Dialog.Description className="sr-only">
            {t('new-task-hint', 'Name the task; everything else can wait.')}
          </Dialog.Description>
        </Dialog.Header>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            form.submit();
          }}
        >
          {/* First in the form, so the dialog opens with the cursor in it. */}
          <input
            aria-label={t('name', 'Name')}
            placeholder={t('task-name-placeholder', 'Task name')}
            required
            maxLength={500}
            value={draft.name}
            onChange={(event) => set({ name: event.target.value })}
            className="w-full bg-transparent text-lg font-semibold outline-none placeholder:text-muted-foreground"
          />
          <div className="text-sm">
            <Editor
              key={form.editorKey}
              initialContent={draft.description ?? undefined}
              onChange={(description) => set({ description })}
              scope="operation-new-task"
            />
          </div>
          <DraftOptions form={form} teamId={teamId} projectId={projectId} />
          {!form.choices.length && !form.teamsPending && (
            <p className="text-sm text-muted-foreground">
              {t('join-team-first', 'Join a team in Operation settings to create tasks.')}
            </p>
          )}
          <Dialog.Footer>
            <Button type="button" variant="ghost" onClick={form.close}>
              {t('cancel', 'Cancel')}
            </Button>
            <Button type="submit" disabled={!form.current || !draft.name.trim() || form.pending}>
              {t('create-task', 'Create task')}
            </Button>
          </Dialog.Footer>
        </form>
      </Dialog.Content>
    </Dialog>
  );
};
