import { type InfiniteData, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import type { BulkTaskChanges, Task, TaskChanges, TaskPage } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';

/** What a cell or card changes in place; the API reads dates as Dates. */
export type RowChanges = Omit<TaskChanges, 'teamId' | 'startDate' | 'targetDate'> & {
  startDate?: Date | null;
  targetDate?: Date | null;
};

type Lists = InfiniteData<TaskPage>;

/**
 * Shows a change in every loaded task list before the API answers, and puts
 * the lists back if it refuses.
 */
const useOptimistic = () => {
  const queryClient = useQueryClient();
  const { t } = useTranslation('operation');
  // Only the paged lists: a contact's Tasks tab is a plain query, refetched when the change settles.
  const queryKey = orpc.tasks.list.key({ type: 'infinite' });

  const apply = async (jobs: { ids: string[]; patch: Partial<Task> }[]) => {
    await queryClient.cancelQueries({ queryKey });

    const before = queryClient.getQueriesData<Lists>({ queryKey });
    const patches = new Map(jobs.flatMap((job) => job.ids.map((id) => [id, job.patch])));

    queryClient.setQueriesData<Lists>({ queryKey }, (data) =>
      data
        ? {
            ...data,
            pages: data.pages.map((page) => ({
              ...page,
              items: page.items.map((task) => ({ ...task, ...patches.get(task.id) })),
            })),
          }
        : data,
    );

    return before;
  };

  const undo = (error: unknown, before: Awaited<ReturnType<typeof apply>> | undefined) => {
    for (const [key, data] of before ?? []) queryClient.setQueryData(key, data);

    toast({
      variant: 'destructive',
      title: t('save-failed', 'Could not save'),
      description: error instanceof Error ? error.message : String(error),
    });
  };

  const settle = () => {
    void queryClient.invalidateQueries({ queryKey: orpc.tasks.key() });
  };

  return { apply, undo, settle };
};

/**
 * One task's change from a list row or a board card. `shown` is what the
 * lists show until the API answers, such as the new status's type.
 */
export const useTaskUpdate = () => {
  const { apply, undo, settle } = useOptimistic();

  const mutation = useMutation(orpc.tasks.update.mutationOptions({ onSettled: settle }));

  return {
    pending: mutation.isPending,
    change: async (task: Task, changes: RowChanges, shown: Partial<Task> = {}) => {
      let before: Awaited<ReturnType<typeof apply>> | undefined;

      // Each change awaits its own promise: `mutate`'s per-call `onError` fires only for
      // the latest call, so a change that fails after a newer one started kept its look.
      try {
        before = await apply([{ ids: [task.id], patch: { ...changes, ...shown } }]);
        await mutation.mutateAsync({ id: task.id, ...changes });
      } catch (error) {
        undo(error, before);
      }
    },
  };
};

/** Some tasks and the change they get; `shown` as for `useTaskUpdate`. */
export type BulkJob = { ids: string[]; changes: BulkTaskChanges; shown?: Partial<Task> };

/** The API takes up to 200 tasks a call to change, 100 to delete. */
export const chunks = (ids: string[], size = 200) =>
  Array.from({ length: Math.ceil(ids.length / size) }, (_, index) =>
    ids.slice(index * size, (index + 1) * size),
  );

/**
 * Changes to the selection: one job per team when a status differs by team.
 * The lists show them at once; one toast says how many saved.
 */
export const useBulkUpdate = () => {
  const { apply, undo, settle } = useOptimistic();
  const { t } = useTranslation('operation');
  const mutation = useMutation(orpc.tasks.updateMany.mutationOptions({ onSettled: settle }));

  const change = async (jobs: BulkJob[]) => {
    let before: Awaited<ReturnType<typeof apply>> | undefined;

    try {
      before = await apply(
        jobs.map((job) => ({ ids: job.ids, patch: { ...job.changes, ...job.shown } })),
      );

      const saved = await Promise.all(
        jobs.flatMap((job) =>
          chunks(job.ids).map((ids) => mutation.mutateAsync({ ids, changes: job.changes })),
        ),
      );

      toast({
        title: t('tasks-updated', 'Updated {{count}} tasks', { count: saved.flat().length }),
      });
    } catch (error) {
      undo(error, before);
    }
  };

  return { pending: mutation.isPending, change };
};
