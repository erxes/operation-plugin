import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { paths } from '../layout/paths.ts';
import { useMutationHandlers } from '../lib/mutations.ts';
import type { Template } from '../lib/types.ts';
import { orpc } from '../orpc.ts';

export type Draft = {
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

const pick = <T>(value: unknown, is: (value: unknown) => value is T, fallback: T) =>
  is(value) ? value : fallback;

const isString = (value: unknown): value is string => typeof value === 'string';

const isNumber = (value: unknown): value is number => typeof value === 'number';

/** The fields a template sets; the draft keeps the rest. */
const fromTemplate = (defaults: Template['defaults'], draft: Draft): Partial<Draft> => ({
  name: pick(defaults.name, isString, draft.name),
  description: pick(defaults.description, isString, draft.description ?? '') || null,
  priority: pick(defaults.priority, isNumber, draft.priority),
  assigneeId: pick(defaults.assigneeId, isString, draft.assigneeId ?? '') || null,
  statusId: pick(defaults.statusId, isString, draft.statusId ?? '') || null,
});

/**
 * The new-task form's state: the draft, the teams it may go to, the chosen
 * team's templates, and submit, which opens the created task.
 */
export const useTaskDraft = ({
  teamId,
  projectId,
  projectTeamIds,
  cycleId,
  onOpenChange,
}: {
  teamId?: string;
  projectId?: string;
  projectTeamIds?: string[];
  cycleId?: string;
  onOpenChange: (open: boolean) => void;
}) => {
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
    set(
      fromTemplate(templates.data?.find((template) => template.id === id)?.defaults ?? {}, draft),
    );
    setEditorKey((key) => key + 1);
  };

  const submit = () => {
    if (!current || !draft.name.trim()) return;

    create.mutate(
      {
        ...draft,
        teamId: current,
        name: draft.name.trim(),
        statusId: draft.statusId ?? undefined,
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

  return {
    draft,
    set,
    current,
    choices,
    teamsPending: teams.isPending,
    templates: templates.data ?? [],
    editorKey,
    close,
    applyTemplate,
    submit,
    pending: create.isPending,
  };
};
