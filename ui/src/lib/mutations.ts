import { useQueryClient, type QueryKey } from '@tanstack/react-query';
import { toast } from 'erxes-ui';
import { useTranslation } from 'react-i18next';

/**
 * `onSuccess` refetches `keys`; `onError` shows the API's message (a missing
 * permission, a conflict) in a toast and refetches `keys` too, so a change shown
 * before the answer (a drag, an inline edit) goes back to what was saved.
 */
export const useMutationHandlers = (keys: QueryKey[], onDone?: () => void) => {
  const queryClient = useQueryClient();
  const { t } = useTranslation('operation');

  return {
    onSuccess: () => {
      for (const queryKey of keys) void queryClient.invalidateQueries({ queryKey });
      onDone?.();
    },
    onError: (error: Error) => {
      for (const queryKey of keys) void queryClient.invalidateQueries({ queryKey });
      toast({
        variant: 'destructive',
        title: t('save-failed', 'Could not save'),
        description: error.message,
      });
    },
  };
};
