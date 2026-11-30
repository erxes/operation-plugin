import { useMutation, useQuery } from '@tanstack/react-query';
import type { TRecordContacts, TRecordDataFields } from 'erxes-ui';
import { paths } from '~/layout/paths.ts';
import { useLive } from '~/lib/live.ts';
import { TASK_LIMITS } from '~/lib/propertyLimits.ts';
import { useMutationHandlers } from '~/lib/mutations.ts';
import type { TaskChanges } from '~/lib/types.ts';
import { orpc, PLUGIN } from '~/orpc.ts';

/** A task in core's side panel: `useOpenRecord().open({ contentType: TASK_TYPE, contentId })`. */
export const TASK_TYPE = `${PLUGIN}:task`;

/** The task's timeline in core: the manifest's `timelines` type, for the Activity tab. */
export const TASK_TIMELINE = `${PLUGIN}.task`;

/** The task on its own page, where its panel's expand button leads. */
export const taskPath = paths.task;

/** Data Extensions fields on tasks: core keeps them and draws the Fields tab; the task the values. */
export const taskDataFields: TRecordDataFields = {
  type: TASK_TIMELINE,
  values: (id) => orpc.tasks.properties.queryOptions({ input: { id } }),
  save: (id, patch) => orpc.tasks.setProperties.call({ id, patch }),
  limits: TASK_LIMITS,
  // Under the task's key, so moving it to another team or project shows that one's groups.
  appliesTo: (id) => ({
    queryKey: [...orpc.tasks.get.queryKey({ input: { id } }), 'applies-to'],
    queryFn: async ({ signal }) => {
      const task = await orpc.tasks.get.call({ id }, { signal });

      return { team: [task.teamId], project: task.projectId ? [task.projectId] : [] };
    },
  }),
};

/** The task a panel shows, and its team; its slots share these queries, kept live. */
export const useTask = (id: string) => {
  const task = useQuery(orpc.tasks.get.queryOptions({ input: { id } }));

  const team = useQuery({
    ...orpc.teams.get.queryOptions({ input: { id: task.data?.teamId ?? '' } }),
    enabled: Boolean(task.data),
  });

  useLive([`task.${id}`], [orpc.tasks.get.key({ input: { id } })]);

  return {
    task: task.data,
    team: team.data,
    error: task.error ?? team.error,
    pending: task.isPending || (Boolean(task.data) && team.isPending),
    retry: () => void (task.error ? task.refetch() : team.refetch()),
  };
};

/** Saves a change to a task, refreshing the lists it shows in. */
export const useTaskSave = (id: string) => {
  const keys = [orpc.tasks.key(), orpc.projects.key(), orpc.cycles.key()];
  const update = useMutation(orpc.tasks.update.mutationOptions(useMutationHandlers(keys)));

  return { update, save: (changes: TaskChanges) => update.mutate({ id, ...changes }) };
};

/**
 * The task's customer and company, for the relation tabs other plugins add to it. Under the
 * task's own key, so a change to the task refetches them.
 */
export const taskContacts = (id: string) => ({
  queryKey: [...orpc.tasks.get.queryKey({ input: { id } }), 'contacts'],
  queryFn: async ({ signal }: { signal: AbortSignal }): Promise<TRecordContacts> => {
    const task = await orpc.tasks.get.call({ id }, { signal });

    return {
      customerIds: task.customerId ? [task.customerId] : [],
      companyIds: task.companyId ? [task.companyId] : [],
    };
  },
});
