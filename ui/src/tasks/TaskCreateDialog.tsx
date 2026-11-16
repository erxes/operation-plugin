import { Button, Checkbox, Dialog, Editor } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { DraftOptions } from './TaskDraftFields.tsx';
import { DraftAvailability } from './DraftAvailability.tsx';
import type { DraftContext } from './useDraftState.ts';
import { useTaskDraft } from './useTaskDraft.ts';

const CreateFooter = ({ form }: { form: ReturnType<typeof useTaskDraft> }) => {
  const { t } = useTranslation('operation');
  const { draft } = form;

  return (
    <Dialog.Footer>
      <label className="flex flex-1 items-center gap-2 text-sm">
        <Checkbox
          checked={form.createMore}
          onCheckedChange={(checked) => form.setCreateMore(checked)}
        />
        {t('create-more', 'Create more')}
      </label>
      <Button type="button" variant="ghost" onClick={form.close}>
        {t('cancel', 'Cancel')}
      </Button>
      <Button
        type="submit"
        disabled={!form.canCreate || !form.current || !draft.name.trim() || form.pending}
      >
        {t('create-task', 'Create task')}
      </Button>
    </Dialog.Footer>
  );
};

type TaskCreateProps = DraftContext & { open: boolean; onOpenChange: (open: boolean) => void };

const cssVariables: Record<`--${string}`, string> = { '--available-height': '90dvh' };

export const TaskCreateDialog = (props: TaskCreateProps) => (
  <TaskCreateForm
    key={[props.teamId, props.projectId, props.cycleId, props.defaultStatusId].join(':')}
    {...props}
  />
);

const TaskCreateForm = ({
  open,
  onOpenChange,
  teamId,
  projectId,
  projectTeamIds,
  cycleId,
  defaultStatusId,
}: TaskCreateProps) => {
  const { t } = useTranslation('operation');

  const form = useTaskDraft({
    teamId,
    projectId,
    projectTeamIds,
    cycleId,
    defaultStatusId,
    onOpenChange,
  });

  const { draft, set } = form;

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(true) : form.close())}>
      <Dialog.Content
        className="max-h-(--available-height) max-w-2xl overflow-y-auto hide-scroll"
        style={cssVariables}
      >
        <Dialog.Header>
          <Dialog.Title>{t('new-task', 'New task')}</Dialog.Title>
          <Dialog.Description className="sr-only">
            {t('new-task-hint', 'Name the task; everything else can wait.')}
          </Dialog.Description>
        </Dialog.Header>
        <form
          aria-label={t('new-task', 'New task')}
          className="flex flex-col gap-4"
          onKeyDownCapture={(event) => {
            if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
              event.preventDefault();
              form.submit();
            }
          }}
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
          <DraftAvailability form={form} />
          <CreateFooter form={form} />
        </form>
      </Dialog.Content>
    </Dialog>
  );
};
