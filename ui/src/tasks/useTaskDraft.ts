import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { paths } from '../layout/paths.ts';
import { useMutationHandlers } from '../lib/mutations.ts';
import { useMe } from '../lib/me.ts';
import { fromTemplate } from './taskDraft.ts';
import { type DraftContext, useDraftState } from './useDraftState.ts';

import { orpc } from '../orpc.ts';

/**
 * The new-task form's state: the draft, the teams it may go to, the chosen
 * team's templates, and submit, which opens the created task.
 */
export const useTaskDraft = ({
  teamId,
  projectId,
  projectTeamIds,
  cycleId,
  defaultStatusId,
  onOpenChange,
}: DraftContext & { onOpenChange: (open: boolean) => void }) => {
  const navigate = useNavigate();
  const { t } = useTranslation('operation');
  const me = useMe();
  const [createMore, setCreateMore] = useState(false);
  const state = useDraftState({ teamId, projectId, projectTeamIds, cycleId, defaultStatusId });
  const { draft, set, current, editorKey, setEditorKey } = state;

  const close = () => {
    onOpenChange(false);
    state.close();
  };

  const templates = useQuery({
    ...orpc.templates.list.queryOptions({ input: { teamId: current } }),
    enabled: Boolean(current),
  });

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
    if (!current || !draft.name.trim() || create.isPending || !me.can('task.create')) return;

    create.mutate(
      {
        ...draft,
        teamId: current,
        name: draft.name.trim(),
        statusId: draft.statusId ?? undefined,
        assigneeId: draft.assigneeId,
      },
      {
        onSuccess: (task) => {
          toast({ title: t('task-created', 'Task created') });

          if (createMore) set({ name: '' });
          else {
            close();
            void navigate(paths.task(task.id));
          }
        },
      },
    );
  };

  return {
    draft: draft,
    set,
    current,
    choices: state.choices,
    teamsPending: state.choicesPending,
    choicesError: state.choicesError,
    retryChoices: state.retryChoices,
    templates: templates.data ?? [],
    editorKey,
    close,
    applyTemplate,
    submit,
    pending: create.isPending,
    selectedTeam: state.selectedTeam,
    createMore,
    setCreateMore,
    canCreate: me.can('task.create'),
  };
};
