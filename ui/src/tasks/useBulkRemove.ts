import { useMutation } from '@tanstack/react-query';
import { toast, useConfirm, useOpenRecord } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useMutationHandlers } from '../lib/mutations.ts';
import { orpc } from '../orpc.ts';
import { TASK_TYPE } from './record/taskRecord.ts';
import { chunks } from './useTaskChanges.ts';

/**
 * Deletes the selected tasks, 100 a call, after the member confirms; then clears the selection
 * and takes them out of core's panel.
 */
export const useBulkRemove = (clearSelection: () => void) => {
  const { t } = useTranslation('operation');
  const { confirm } = useConfirm();
  const { dismiss } = useOpenRecord();

  const remove = useMutation(
    orpc.tasks.removeMany.mutationOptions(useMutationHandlers([orpc.tasks.key()])),
  );

  const removeAll = async (ids: string[]) => {
    try {
      const removed = await Promise.all(
        chunks(ids, 100).map((batch) => remove.mutateAsync({ ids: batch })),
      );

      const removedIds = removed.flatMap((batch) => batch.ids);

      toast({ title: t('tasks-deleted', 'Deleted {{count}} tasks', { count: removedIds.length }) });
      clearSelection();

      for (const id of removedIds) dismiss({ contentType: TASK_TYPE, contentId: id });
    } catch {
      // useMutationHandlers showed the API's message; the selection stays for another try.
    }
  };

  return (ids: string[]) =>
    void confirm({
      message: t('delete-tasks-confirm', 'Delete {{count}} tasks?', { count: ids.length }),
      options: {
        description: t('delete-tasks-hint', 'Their notes and history go with them.'),
        okLabel: t('delete', 'Delete'),
        variants: { ok: 'destructive' },
      },
    }).then(() => removeAll(ids));
};
