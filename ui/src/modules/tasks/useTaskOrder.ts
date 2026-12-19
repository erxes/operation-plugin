import { type InfiniteData, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import type { Task, TaskPage } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import type { GroupFilter } from './useTasks.ts';

type Lists = InfiniteData<TaskPage>;

/** A list's query in manual order names its group in its input. */
const ManualKey = z.tuple([
  z.unknown(),
  z.object({
    input: z.object({
      sort: z.literal('manual'),
      groupBy: z.string().optional(),
      groupValue: z.string().nullable().optional(),
    }),
  }),
]);

/** The list with `task` taken out and put back above `beforeId`, or last without one. */
const placeIn = (data: Lists, task: Task, beforeId: string | null): Lists => {
  const pages = data.pages.map((page) => ({
    ...page,
    items: page.items.filter((each) => each.id !== task.id),
  }));

  const at = pages.findIndex((page) => page.items.some((each) => each.id === beforeId));
  const index = at === -1 ? pages.length - 1 : at;

  return {
    ...data,
    pages: pages.map((page, pageIndex) => {
      if (pageIndex !== index) return page;

      const position = page.items.findIndex((each) => each.id === beforeId);
      const items = [...page.items];

      items.splice(position === -1 ? items.length : position, 0, task);

      return { ...page, items };
    }),
  };
};

/**
 * Puts a task between two others in the manual order: the group's loaded lists show it there at
 * once, a refusal puts them back.
 */
export const useTaskReorder = () => {
  const queryClient = useQueryClient();
  const { t } = useTranslation('operation');

  const mutation = useMutation(
    orpc.tasks.move.mutationOptions({
      onSettled: () => queryClient.invalidateQueries({ queryKey: orpc.tasks.key() }),
    }),
  );

  return async (
    task: Task,
    group: GroupFilter,
    { afterId, beforeId }: { afterId: string | null; beforeId: string | null },
  ) => {
    const queryKey = orpc.tasks.list.key({ type: 'infinite' });
    const before = queryClient.getQueriesData<Lists>({ queryKey });

    await queryClient.cancelQueries({ queryKey });

    for (const [key, data] of before) {
      const input = ManualKey.safeParse(key).data?.[1].input;

      if (data && input?.groupBy === group.groupBy && input.groupValue === group.groupValue) {
        queryClient.setQueryData(key, placeIn(data, task, beforeId));
      }
    }

    try {
      await mutation.mutateAsync({ id: task.id, afterId, beforeId });
    } catch (error) {
      for (const [key, data] of before) queryClient.setQueryData(key, data);

      toast({
        variant: 'destructive',
        title: t('save-failed', 'Could not save'),
        description: error instanceof Error ? error.message : String(error),
      });
    }
  };
};
