import { IconClockPlus, IconPlayerPlayFilled, IconPlayerStopFilled } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Button, PanelSection, usePanelExpanded, useRecordPanel } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLive } from '~/lib/live.ts';
import { useMe } from '~/lib/me.ts';
import type { Task, TimeEntry } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { formatClock, formatDuration } from './duration.ts';
import { TimeEntryForm } from './TimeEntryForm.tsx';
import { TimeEntryRow } from './TimeEntryRow.tsx';
import { TimeEstimate } from './TimeEstimate.tsx';
import { useElapsed, useRunningTimer, useTimerActions } from './useTime.ts';

/** The tab with every entry, beside Overview on the task's page and in its panel. */
const TIME_TAB = 'time';

/** A task's logged time, refetched when anyone logs on it. */
export const useTaskTime = (taskId: string) => {
  useLive([`task.${taskId}`], [orpc.time.key()]);

  return useQuery(orpc.time.entries.queryOptions({ input: { taskId } }));
};

/** Start, or the running clock to stop: one timer per member, as in ClickUp and Toggl. */
const TimerButton = ({ task }: { task: Task }) => {
  const { t } = useTranslation('operation');
  const running = useRunningTimer();
  const { start, stop, pending } = useTimerActions();
  const here = running?.task.id === task.id;
  const elapsed = useElapsed(here ? running.entry.startedAt : null);

  if (here) {
    return (
      <Button
        variant="secondary"
        size="sm"
        disabled={pending}
        onClick={() => stop.mutate(undefined)}
      >
        <IconPlayerStopFilled className="text-destructive" />
        <span className="tabular-nums">{formatClock(elapsed)}</span>
        <span className="sr-only">{t('stop-timer', 'Stop timer')}</span>
      </Button>
    );
  }

  return (
    <Button
      variant="secondary"
      size="sm"
      disabled={pending || Boolean(task.archivedAt)}
      onClick={() => start.mutate({ taskId: task.id })}
    >
      <IconPlayerPlayFilled />
      {t('start-timer', 'Start timer')}
    </Button>
  );
};

/** Whose entries the member may change: their own, or anyone's with time.manage. */
const useCanChange = () => {
  const me = useMe();

  return (entry: TimeEntry) =>
    me.can('time.manage') || (me.can('time.log') && entry.memberId === me.userId);
};

/** Entries, each turning into its form to change it. */
const EntryList = ({ taskId, entries }: { taskId: string; entries: TimeEntry[] }) => {
  const { t } = useTranslation('operation');
  const canChange = useCanChange();
  const [editing, setEditing] = useState<string | null>(null);

  return (
    <ul aria-label={t('logged-time', 'Logged time')} className="flex flex-col">
      {entries.map((entry) =>
        editing === entry.id ? (
          <li key={entry.id} className="rounded-md border p-3">
            <TimeEntryForm taskId={taskId} entry={entry} onDone={() => setEditing(null)} />
          </li>
        ) : (
          <TimeEntryRow
            key={entry.id}
            entry={entry}
            canChange={canChange(entry)}
            onEdit={() => setEditing(entry.id)}
          />
        ),
      )}
    </ul>
  );
};

/** How many entries the Detail tab shows before "All logged time". */
const SHOWN = 3;

/**
 * On the task's Detail: its total, the timer, Log time, and the latest entries; the Time tab
 * shows them all. On the task's own page the Time tab sits beside Detail, so Detail lists none.
 */
export const TaskTimeSection = ({ task, all = false }: { task: Task; all?: boolean }) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const panel = useRecordPanel();
  const expanded = usePanelExpanded();
  const shown = all ? Infinity : expanded ? 0 : SHOWN;
  const query = useTaskTime(task.id);
  const [logging, setLogging] = useState(false);
  const entries = query.data?.items ?? [];
  const canLog = me.can('time.log') && !task.archivedAt;

  return (
    <PanelSection title={t('time-tracking', 'Time tracking')} nested>
      <div className="flex flex-wrap items-center gap-2 px-2">
        <span className="mr-auto text-sm">
          {query.data && query.data.totalSeconds > 0 ? (
            <span className="font-medium tabular-nums">
              {formatDuration(query.data.totalSeconds)}
            </span>
          ) : (
            <span className="text-muted-foreground">{t('no-time-logged', 'No time logged')}</span>
          )}
        </span>
        {canLog && <TimerButton task={task} />}
        {canLog && !logging && (
          <Button variant="ghost" size="sm" onClick={() => setLogging(true)}>
            <IconClockPlus />
            {t('log-time', 'Log time')}
          </Button>
        )}
      </div>
      <TimeEstimate task={task} logged={query.data?.totalSeconds ?? 0} />
      {logging && (
        <div className="rounded-md border p-3">
          <TimeEntryForm taskId={task.id} onDone={() => setLogging(false)} />
        </div>
      )}
      {entries.length > 0 && shown > 0 && (
        <EntryList taskId={task.id} entries={entries.slice(0, shown)} />
      )}
      {panel && entries.length > shown && (
        <Button variant="ghost" size="sm" onClick={() => panel.setTab(TIME_TAB)}>
          {t('all-logged-time', 'All logged time ({{count}})', { count: entries.length })}
        </Button>
      )}
    </PanelSection>
  );
};
