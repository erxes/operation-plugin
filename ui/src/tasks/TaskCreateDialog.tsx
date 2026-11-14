import { useMutation, useQuery } from '@tanstack/react-query';
import { Button, Dialog, Editor, Input, Label, Select } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import {
  DateField,
  MemberPicker,
  PriorityPicker,
  ProjectPicker,
  StatusPicker,
} from '../components/pickers.tsx';
import { paths } from '../layout/paths.ts';
import { useMutationHandlers } from '../lib/mutations.ts';
import { orpc } from '../orpc.ts';

type Draft = {
  teamId: string;
  name: string;
  description: string | null;
  statusId: string | null;
  priority: number;
  assigneeId: string | null;
  projectId: string | null;
  targetDate: Date | null;
};

const blank = (teamId: string, projectId?: string): Draft => ({
  teamId,
  name: '',
  description: null,
  statusId: null,
  priority: 0,
  assigneeId: null,
  projectId: projectId ?? null,
  targetDate: null,
});

const pick = <T,>(value: unknown, is: (value: unknown) => value is T, fallback: T) =>
  is(value) ? value : fallback;

const isString = (value: unknown): value is string => typeof value === 'string';

const isNumber = (value: unknown): value is number => typeof value === 'number';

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
  const navigate = useNavigate();
  const teams = useQuery(orpc.teams.list.queryOptions({ input: { mine: true } }));
  const choices = (teams.data ?? []).filter(
    (team) => !projectTeamIds || projectTeamIds.includes(team.id),
  );
  const firstTeam = teamId ?? choices[0]?.id ?? '';
  const [draft, setDraft] = useState<Draft>(() => blank(firstTeam, projectId));
  const [editorKey, setEditorKey] = useState(0);
  const current = draft.teamId || firstTeam;
  const templates = useQuery({
    ...orpc.templates.list.queryOptions({ input: { teamId: current } }),
    enabled: Boolean(current),
  });
  const set = (changes: Partial<Draft>) => setDraft((before) => ({ ...before, ...changes }));
  const close = () => {
    onOpenChange(false);
    setDraft(blank(firstTeam, projectId));
    setEditorKey((key) => key + 1);
  };
  const create = useMutation(
    orpc.tasks.create.mutationOptions(useMutationHandlers([orpc.tasks.key(), orpc.projects.key()])),
  );

  const applyTemplate = (id: string) => {
    const defaults = templates.data?.find((template) => template.id === id)?.defaults ?? {};

    set({
      name: pick(defaults.name, isString, draft.name),
      description: pick(defaults.description, isString, draft.description ?? '') || null,
      priority: pick(defaults.priority, isNumber, draft.priority),
      assigneeId: pick(defaults.assigneeId, isString, draft.assigneeId ?? '') || null,
      statusId: pick(defaults.statusId, isString, draft.statusId ?? '') || null,
    });
    setEditorKey((key) => key + 1);
  };

  const submit = () => {
    if (!current || !draft.name.trim()) return;

    create.mutate(
      {
        teamId: current,
        name: draft.name.trim(),
        description: draft.description,
        statusId: draft.statusId ?? undefined,
        priority: draft.priority,
        assigneeId: draft.assigneeId,
        projectId: draft.projectId,
        targetDate: draft.targetDate,
        cycleId: cycleId ?? undefined,
      },
      {
        onSuccess: (task) => {
          close();
          void navigate(paths.task(task.id));
        },
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(true) : close())}>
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
            submit();
          }}
        >
          <div className="flex flex-wrap gap-2">
            {!teamId && (
              <Select
                value={current}
                onValueChange={(next) =>
                  set({
                    teamId: next,
                    statusId: null,
                    assigneeId: null,
                    projectId: projectId ?? null,
                  })
                }
              >
                <Select.Trigger className="h-8 w-auto min-w-32" aria-label={t('team', 'Team')}>
                  <Select.Value placeholder={t('team', 'Team')} />
                </Select.Trigger>
                <Select.Content>
                  {choices.map((team) => (
                    <Select.Item key={team.id} value={team.id}>
                      {team.name}
                    </Select.Item>
                  ))}
                </Select.Content>
              </Select>
            )}
            {Boolean(templates.data?.length) && (
              <Select onValueChange={applyTemplate}>
                <Select.Trigger
                  className="h-8 w-auto min-w-32"
                  aria-label={t('template', 'Template')}
                >
                  <Select.Value placeholder={t('use-template', 'Use a template')} />
                </Select.Trigger>
                <Select.Content>
                  {templates.data?.map((template) => (
                    <Select.Item key={template.id} value={template.id}>
                      {template.name}
                    </Select.Item>
                  ))}
                </Select.Content>
              </Select>
            )}
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="task-name">{t('name', 'Name')}</Label>
            <Input
              id="task-name"
              required
              maxLength={500}
              value={draft.name}
              onChange={(event) => set({ name: event.target.value })}
            />
          </div>
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">{t('description', 'Description')}</span>
            <div>
              <Editor
                key={editorKey}
                initialContent={draft.description ?? undefined}
                onChange={(description) => set({ description })}
                scope="operation-new-task"
              />
            </div>
          </div>
          {current && (
            <div className="flex flex-wrap gap-2">
              <StatusPicker
                variant="outline"
                teamId={current}
                value={draft.statusId ?? ''}
                onChange={(statusId) => set({ statusId })}
                placeholder={t('default-status', 'Default status')}
              />
              <PriorityPicker
                variant="outline"
                value={draft.priority}
                onChange={(priority) => set({ priority: priority ?? 0 })}
              />
              <MemberPicker
                variant="outline"
                className="max-w-48"
                teamIds={[current]}
                value={draft.assigneeId}
                onChange={(assigneeId) => set({ assigneeId })}
              />
              {!projectId && (
                <ProjectPicker
                  variant="outline"
                  className="max-w-48"
                  teamId={current}
                  value={draft.projectId}
                  onChange={(next) => set({ projectId: next })}
                />
              )}
              <DateField
                variant="outline"
                value={draft.targetDate}
                onChange={(targetDate) => set({ targetDate })}
                placeholder={t('due-date', 'Due date')}
              />
            </div>
          )}
          {!choices.length && !teams.isPending && (
            <p className="text-sm text-muted-foreground">
              {t('join-team-first', 'Join a team in Operation settings to create tasks.')}
            </p>
          )}
          <Dialog.Footer>
            <Button type="button" variant="ghost" onClick={close}>
              {t('cancel', 'Cancel')}
            </Button>
            <Button type="submit" disabled={!current || !draft.name.trim() || create.isPending}>
              {t('create-task', 'Create task')}
            </Button>
          </Dialog.Footer>
        </form>
      </Dialog.Content>
    </Dialog>
  );
};
