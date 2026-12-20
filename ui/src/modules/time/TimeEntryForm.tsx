import { IconCalendar, IconClock, IconMessage } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { DateField, Input, PanelFormRow, Textarea, toIsoDay } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { InlineForm } from '~/components/InlineForm.tsx';
import { useMutationHandlers } from '~/lib/mutations.ts';
import type { TimeEntry } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { formatDuration, parseDuration } from './duration.ts';

/**
 * When logged time started: today's ends now, as if the timer had just stopped; another day's
 * sits at its noon, so the day stays the same in any time zone near the member's.
 */
const startOf = (day: string, seconds: number) => {
  if (day === toIsoDay(new Date())) {
    const midnight = new Date(`${day}T00:00:00`).getTime();

    return new Date(Math.max(midnight, Date.now() - seconds * 1000));
  }

  return new Date(`${day}T12:00:00`);
};

/** How long and which day: what a stopped entry has and a running one does not yet. */
const LengthRows = ({
  length,
  day,
  today,
  error,
  onLength,
  onDay,
}: {
  length: string;
  day: string;
  today: string;
  error: string | undefined;
  onLength: (length: string) => void;
  onDay: (day: string) => void;
}) => {
  const { t } = useTranslation('operation');

  return (
    <>
      <PanelFormRow
        label={t('time-spent', 'Time spent')}
        icon={IconClock}
        htmlFor="operation-time-length"
        required
        error={error}
        hint={t('time-length-hint', 'Such as 1h 30m, 45m or 1.5h')}
      >
        <Input
          id="operation-time-length"
          value={length}
          placeholder="1h 30m"
          autoComplete="off"
          onChange={(event) => onLength(event.target.value)}
        />
      </PanelFormRow>
      <PanelFormRow label={t('day', 'Day')} icon={IconCalendar}>
        <DateField
          aria-label={t('day', 'Day')}
          variant="input"
          value={day}
          max={today}
          onSave={(picked) => onDay(picked ?? today)}
        />
      </PanelFormRow>
    </>
  );
};

/**
 * Log time on a task by hand, or change an entry: how long, which day and a note. The length
 * reads as Jira's does: "1h 30m", "90m", "1.5h", "1:30", or minutes alone.
 */
export const TimeEntryForm = ({
  taskId,
  entry,
  onDone,
}: {
  taskId: string;
  entry?: TimeEntry;
  onDone: () => void;
}) => {
  const { t } = useTranslation('operation');
  const handlers = useMutationHandlers([orpc.time.key()], onDone);
  const log = useMutation(orpc.time.log.mutationOptions(handlers));
  const update = useMutation(orpc.time.update.mutationOptions(handlers));
  const running = entry !== undefined && entry.seconds === null;

  const [today] = useState(() => toIsoDay(new Date()));
  const [length, setLength] = useState(entry?.seconds ? formatDuration(entry.seconds) : '');
  const [day, setDay] = useState(() => (entry ? toIsoDay(new Date(entry.startedAt)) : today));
  const [note, setNote] = useState(entry?.note ?? '');
  const [submitted, setSubmitted] = useState(false);
  const seconds = parseDuration(length);

  const submit = () => {
    setSubmitted(true);

    if (running) return update.mutate({ id: entry.id, note: note.trim() || null });

    if (seconds === null) return;

    const startedAt = startOf(day, seconds);

    if (entry) {
      update.mutate({ id: entry.id, seconds, startedAt, note: note.trim() || null });
    } else {
      log.mutate({ taskId, seconds, startedAt, note: note.trim() || undefined });
    }
  };

  return (
    <InlineForm
      title={entry ? t('edit-time', 'Change logged time') : t('log-time', 'Log time')}
      saveLabel={entry ? t('save', 'Save') : t('log', 'Log')}
      saving={log.isPending || update.isPending}
      onCancel={onDone}
      onSubmit={submit}
    >
      {!running && (
        <LengthRows
          length={length}
          day={day}
          today={today}
          error={
            submitted && seconds === null
              ? t('time-length-invalid', 'Type a length such as 1h 30m, 45m or 1.5h')
              : undefined
          }
          onLength={setLength}
          onDay={setDay}
        />
      )}
      <PanelFormRow label={t('note', 'Note')} icon={IconMessage} htmlFor="operation-time-note">
        <Textarea
          id="operation-time-note"
          rows={2}
          value={note}
          placeholder={t('time-note-placeholder', 'What you worked on')}
          onChange={(event) => setNote(event.target.value)}
        />
      </PanelFormRow>
    </InlineForm>
  );
};
