import {
  type InfiniteData,
  type QueryKey,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { toast } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { chunks } from '~/lib/chunks.ts';
import type { BulkTaskChanges, Task, TaskChanges, TaskPage, TaskSchedule } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { inGroup, loadedTasks, type TaskCounts } from './useTasks.ts';

/** What a cell or card changes in place; the API reads dates as Dates. */
export type RowChanges = Omit<TaskChanges, 'teamId' | 'startDate' | 'targetDate'> & {
  startDate?: Date | null;
  targetDate?: Date | null;
};

type Lists = InfiniteData<TaskPage>;

/** A board column's or list group's query names its status or status type in its input. */
const GroupKey = z.tuple([
  z.unknown(),
  z.object({ input: z.object({ statusId: z.string() }).or(z.object({ statusType: z.number() })) }),
]);

/** One list: the patch applied, and a task that moved into its group put first. */
const patchList = (data: Lists, key: QueryKey, changed: Map<string, Task>): Lists => {
  const group = GroupKey.safeParse(key).data?.[1].input;

  const pages = data.pages.map((page) => ({
    ...page,
    items: page.items.map((task) => changed.get(task.id) ?? task),
  }));

  if (!group) return { ...data, pages };

  const shown = new Set(pages.flatMap((page) => page.items.map((task) => task.id)));

  const arrived = [...changed.values()].filter(
    (task) => !shown.has(task.id) && inGroup(task, group),
  );

  const [first, ...rest] = pages;

  return first
    ? { ...data, pages: [{ ...first, items: [...arrived, ...first.items] }, ...rest] }
    : data;
};

/** Each status's count after tasks move from `before` to `after`. */
const recount = (counts: TaskCounts, moves: [before: Task, after: Task][]): TaskCounts => {
  if (!counts) return counts;

  const rows = counts.statusCounts.map((row) => ({ ...row }));

  const add = (task: Task, step: number) => {
    const row = rows.find((each) => each.statusId === task.statusId);

    if (row) row.count += step;
    else rows.push({ statusId: task.statusId, statusType: task.statusType, count: step });
  };

  for (const [before, after] of moves) {
    add(before, -1);
    add(after, 1);
  }

  return { ...counts, statusCounts: rows.filter((row) => row.count > 0) };
};

/**
 * Shows a change in every loaded task list and timeline before the API answers: a task whose status
 * changes leaves its column or group, joins its new one, and the counts follow. A refusal puts
 * the lists back.
 */
const useOptimistic = () => {
  const queryClient = useQueryClient();
  const { t } = useTranslation('operation');
  // Only the paged lists: a contact's Tasks tab is a plain query, refetched when the change settles.
  const queryKey = orpc.tasks.list.key({ type: 'infinite' });
  const countsKey = orpc.tasks.counts.key();
  const scheduleKey = orpc.tasks.schedule.key();

  const apply = async (jobs: { ids: string[]; patch: Partial<Task> }[]) => {
    await Promise.all([
      queryClient.cancelQueries({ queryKey }),
      queryClient.cancelQueries({ queryKey: countsKey }),
      queryClient.cancelQueries({ queryKey: scheduleKey }),
    ]);

    const schedules = queryClient.getQueriesData<TaskSchedule>({ queryKey: scheduleKey });

    const before = [
      ...queryClient.getQueriesData<Lists>({ queryKey }),
      ...queryClient.getQueriesData<TaskCounts>({ queryKey: countsKey }),
      ...schedules,
    ];

    // A task on the timeline may be in no loaded list.
    const loaded = new Map([
      ...schedules.flatMap(([, data]) => data?.items.map((task) => [task.id, task] as const) ?? []),
      ...loadedTasks(queryClient),
    ]);

    const changed = new Map(
      jobs.flatMap((job) =>
        job.ids.flatMap((id) => {
          const task = loaded.get(id);

          return task ? [[id, { ...task, ...job.patch }] as const] : [];
        }),
      ),
    );

    for (const [key, data] of queryClient.getQueriesData<Lists>({ queryKey })) {
      if (data) queryClient.setQueryData(key, patchList(data, key, changed));
    }

    queryClient.setQueriesData<TaskSchedule>(
      { queryKey: scheduleKey },
      (data) => data && { ...data, items: data.items.map((task) => changed.get(task.id) ?? task) },
    );

    const moves = [...changed.values()].flatMap((after) => {
      const task = loaded.get(after.id);

      return task && task.statusId !== after.statusId ? [[task, after] as [Task, Task]] : [];
    });

    if (moves.length) {
      queryClient.setQueriesData<TaskCounts>({ queryKey: countsKey }, (counts) =>
        recount(counts, moves),
      );
    }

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

  const settle = () => queryClient.invalidateQueries({ queryKey: orpc.tasks.key() });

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

/** The API changes up to 200 tasks a call. */
const TASKS_PER_CHANGE = 200;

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
          chunks(job.ids, TASKS_PER_CHANGE).map((ids) =>
            mutation.mutateAsync({ ids, changes: job.changes }),
          ),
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
