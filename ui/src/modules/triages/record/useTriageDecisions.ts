import { useMutation, useQuery } from '@tanstack/react-query';
import { toast, useRecordPanel } from 'erxes-ui';
import { useAtomValue } from 'jotai';
import { useTranslation } from 'react-i18next';
import { useMutationHandlers } from '~/lib/mutations.ts';
import { STATUS_TYPES, type Task } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { TASK_TYPE } from '@/tasks/record/taskRecord.ts';
import { nextInQueue, triageQueueAtom } from './triageRecord.ts';

/** Where an accepted request can go: backlog first, then the planned and started statuses. */
const ACCEPT_ORDER = [STATUS_TYPES.backlog, STATUS_TYPES.unstarted, STATUS_TYPES.started];

/** The team's statuses a request can be accepted into, in that order. */
const useAcceptStatuses = (teamId: string) => {
  const statuses = useQuery(orpc.statuses.list.queryOptions({ input: { teamId } }));

  return ACCEPT_ORDER.flatMap((type) =>
    (statuses.data ?? [])
      .filter((status) => status.type === type)
      .toSorted((a, b) => a.order - b.order),
  );
};

/**
 * After a decision on the triage page, its next request takes this one's place in the panel, or
 * the panel closes on the last; anywhere else the record stays, now a task.
 */
const useNextRequest = (id: string) => {
  const queue = useAtomValue(triageQueueAtom);
  const panel = useRecordPanel();
  const next = nextInQueue(queue, id);

  return () => {
    if (next === null || !panel) return;

    if (next) panel.replace({ contentType: TASK_TYPE, contentId: next });
    else panel.close();
  };
};

/** Accept, decline, mark as duplicate and snooze, each followed by the next request. */
export const useTriageDecisions = (task: Task) => {
  const { t } = useTranslation('operation');
  const next = useNextRequest(task.id);
  const statuses = useAcceptStatuses(task.teamId);

  const decided = (title: string) => () => {
    toast({ variant: 'success', title, description: task.name });
    next();
  };

  const accept = useMutation(
    orpc.tasks.accept.mutationOptions(
      useMutationHandlers(
        [orpc.tasks.key(), orpc.projects.key(), orpc.cycles.key()],
        decided(t('request-accepted', 'Request accepted')),
      ),
    ),
  );

  const decline = useMutation(
    orpc.tasks.decline.mutationOptions(
      useMutationHandlers([orpc.tasks.key()], decided(t('request-declined', 'Request declined'))),
    ),
  );

  const markDuplicate = useMutation(
    orpc.tasks.markDuplicate.mutationOptions(
      useMutationHandlers(
        [orpc.tasks.key()],
        decided(t('request-duplicate', 'Marked as a duplicate')),
      ),
    ),
  );

  const snooze = useMutation(
    orpc.tasks.snooze.mutationOptions(
      useMutationHandlers([orpc.tasks.key()], decided(t('request-snoozed', 'Snooze saved'))),
    ),
  );

  return {
    accept,
    decline,
    markDuplicate,
    snooze,
    statuses,
    /** Where Accept puts it: the team's first backlog status, as the API does without one. */
    startStatusId: statuses.find((status) => status.type === STATUS_TYPES.backlog)?.id,
  };
};
