import { useMutation } from '@tanstack/react-query';
import { toast } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { chunks } from '~/lib/chunks.ts';
import { useMutationHandlers } from '~/lib/mutations.ts';
import { orpc } from '~/orpc.ts';

/**
 * Archives the selected tasks (with their sub-tasks), or restores them when all are archived,
 * 100 a call; then clears the selection. Nothing is lost, so it asks no confirmation.
 */
export const useBulkArchive = (clearSelection: () => void) => {
  const { t } = useTranslation('operation');
  const handlers = useMutationHandlers([orpc.tasks.key()]);
  const archive = useMutation(orpc.tasks.archive.mutationOptions(handlers));
  const restore = useMutation(orpc.tasks.restore.mutationOptions(handlers));

  return async (ids: string[], restoring: boolean) => {
    const mutation = restoring ? restore : archive;

    try {
      const done = await Promise.all(
        chunks(ids, 100).map((batch) => mutation.mutateAsync({ ids: batch })),
      );

      const count = done.flatMap((batch) => batch.ids).length;

      toast({
        title: restoring
          ? t('tasks-restored', 'Restored {{count}} tasks', { count })
          : t('tasks-archived', 'Archived {{count}} tasks', { count }),
      });
      clearSelection();
    } catch {
      // useMutationHandlers showed the API's message; the selection stays for another try.
    }
  };
};
