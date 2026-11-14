import { useQueryClient, type QueryKey } from '@tanstack/react-query';
import { useLiveSignal } from 'erxes-ui';
import { PLUGIN } from '../orpc.ts';

/**
 * Refetches `keys` when the API signals any of `topics` (`liveSignal` in
 * api/src/db/core-functions.ts): another member's change shows up here.
 */
export const useLive = (topics: string[], keys: QueryKey[]) => {
  const queryClient = useQueryClient();

  useLiveSignal(PLUGIN, topics, () => {
    for (const queryKey of keys) void queryClient.invalidateQueries({ queryKey });
  });
};
