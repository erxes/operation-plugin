import { useMutation, useQuery } from '@tanstack/react-query';
import { toast } from 'erxes-ui';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLive } from '~/lib/live.ts';
import { useMe } from '~/lib/me.ts';
import { useMutationHandlers } from '~/lib/mutations.ts';
import { orpc } from '~/orpc.ts';
import { formatDuration } from './duration.ts';

/** The signed-in member's running timer and its task; it follows starts and stops elsewhere. */
export const useRunningTimer = () => {
  const me = useMe();
  const query = useQuery({ ...orpc.time.running.queryOptions(), enabled: me.loaded });

  useLive(me.userId ? [`time.${me.userId}`] : [], [orpc.time.key()]);

  return query.data ?? null;
};

/** Seconds since `startedAt`, ticking each second while it is set. */
export const useElapsed = (startedAt: Date | string | null | undefined) => {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!startedAt) return;

    const timer = setInterval(() => setNow(Date.now()), 1000);

    return () => clearInterval(timer);
  }, [startedAt]);

  return startedAt ? Math.max(0, (now - new Date(startedAt).getTime()) / 1000) : 0;
};

/** Start and stop the member's timer; stopping says how much it logged. */
export const useTimerActions = () => {
  const { t } = useTranslation('operation');
  const handlers = useMutationHandlers([orpc.time.key()]);

  const logged = (seconds: number | null | undefined) => {
    if (seconds) {
      toast({ title: t('time-logged', 'Logged {{time}}', { time: formatDuration(seconds) }) });
    }
  };

  const start = useMutation(
    orpc.time.start.mutationOptions({
      ...handlers,
      onSuccess: (result) => {
        handlers.onSuccess();
        logged(result.stopped?.seconds);
      },
    }),
  );

  const stop = useMutation(
    orpc.time.stop.mutationOptions({
      ...handlers,
      onSuccess: (entry) => {
        handlers.onSuccess();
        logged(entry?.seconds);
      },
    }),
  );

  return { start, stop, pending: start.isPending || stop.isPending };
};
