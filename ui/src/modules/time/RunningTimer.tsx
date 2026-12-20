import { IconPlayerStopFilled } from '@tabler/icons-react';
import { Button, useOpenRecord } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { taskRef } from '~/lib/format.ts';
import { TASK_TYPE } from '@/tasks/record/taskRecord.ts';
import { formatClock } from './duration.ts';
import { useElapsed, useRunningTimer, useTimerActions } from './useTime.ts';

/**
 * The member's running timer, in the corner of every page as Toggl's and Everhour's sit: the
 * task it runs on, opening it, the clock, and Stop. Nothing while no timer runs.
 */
export const RunningTimer = () => {
  const { t } = useTranslation('operation');
  const running = useRunningTimer();
  const elapsed = useElapsed(running?.entry.startedAt);
  const { stop, pending } = useTimerActions();
  const { open } = useOpenRecord();

  if (!running) return null;

  const { task } = running;

  return (
    <section
      aria-label={t('running-timer', 'Running timer')}
      className="flex max-w-sm items-center gap-2 rounded-full border bg-background py-1 pr-1 pl-3 shadow-md"
    >
      <span aria-hidden className="size-2 shrink-0 animate-pulse rounded-full bg-destructive" />
      <button
        type="button"
        className="flex min-w-0 items-center gap-1.5 text-sm hover:underline"
        onClick={() => open({ contentType: TASK_TYPE, contentId: task.id })}
      >
        <span className="shrink-0 text-muted-foreground">{taskRef(task.teamKey, task.number)}</span>
        <span className="min-w-0 truncate">{task.name}</span>
      </button>
      <span className="shrink-0 text-sm font-medium tabular-nums">{formatClock(elapsed)}</span>
      <Button
        variant="ghost"
        size="icon"
        aria-label={t('stop-timer', 'Stop timer')}
        disabled={pending}
        onClick={() => stop.mutate(undefined)}
      >
        <IconPlayerStopFilled className="text-destructive" />
      </Button>
    </section>
  );
};
