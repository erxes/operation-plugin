import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { fromIsoDay } from '~/lib/format.ts';
import { useMe } from '~/lib/me.ts';
import { orpc } from '~/orpc.ts';
import { blank, type Draft } from './taskDraft.ts';

export type DraftContext = {
  teamId?: string;
  projectId?: string;
  projectTeamIds?: string[];
  cycleId?: string;
  defaultStatusId?: string;
  customerId?: string | null;
  companyId?: string | null;
  milestoneId?: string;
  /** A list group's assignee (null: its "No assignee" group) or priority. */
  assigneeId?: string | null;
  priority?: number;
  /** `yyyy-MM-dd` */
  startDate?: string;
  targetDate?: string;
};

export const useDraftState = ({
  teamId,
  projectId,
  projectTeamIds,
  cycleId,
  defaultStatusId,
  customerId,
  companyId,
  milestoneId,
  assigneeId,
  priority,
  startDate,
  targetDate,
}: DraftContext) => {
  const me = useMe();
  const [assigneeChosen, setAssigneeChosen] = useState(assigneeId !== undefined);
  const teams = useQuery(orpc.teams.list.queryOptions({ input: { mine: true } }));

  const choices = (teams.data ?? []).filter(
    (team) => !projectTeamIds || projectTeamIds.includes(team.id),
  );

  const firstTeam = teamId ?? choices[0]?.id ?? '';

  const [draft, setDraft] = useState<Draft>(() => ({
    ...blank(firstTeam, projectId),
    cycleId: cycleId ?? null,
    statusId: defaultStatusId ?? null,
    customerId: customerId ?? null,
    companyId: companyId ?? null,
    milestoneId: milestoneId ?? null,
    ...(assigneeId !== undefined && { assigneeId }),
    ...(priority !== undefined && { priority }),
    startDate: fromIsoDay(startDate ?? null),
    targetDate: fromIsoDay(targetDate ?? null),
  }));

  const [editorKey, setEditorKey] = useState(0);
  const current = draft.teamId || firstTeam;

  const selected = useQuery({
    ...orpc.teams.get.queryOptions({ input: { id: current } }),
    enabled: Boolean(current),
  });

  const selectedTeam = selected.data ?? choices.find((team) => team.id === current);

  const effectiveDraft = {
    ...draft,
    assigneeId:
      !assigneeChosen && !teamId && !projectId && !cycleId && !customerId && !companyId
        ? (me.userId ?? null)
        : draft.assigneeId,
  };

  const set = (changes: Partial<Draft>) => {
    if ('assigneeId' in changes) setAssigneeChosen(true);
    setDraft((before) => ({ ...before, ...changes }));
  };

  return {
    draft: effectiveDraft,
    set,
    current,
    choices,
    teams,
    selectedTeam,
    choicesPending: teams.isPending || Boolean(current && selected.isPending),
    choicesError: teams.error ?? selected.error,
    retryChoices: () => {
      void teams.refetch();

      if (current) void selected.refetch();
    },
    editorKey,
    setEditorKey,
  };
};
