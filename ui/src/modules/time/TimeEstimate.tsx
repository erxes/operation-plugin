import { IconHourglass } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Button, Input, PanelFormRow } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { InlineForm } from '~/components/InlineForm.tsx';
import { percent } from '~/lib/format.ts';
import { useMe } from '~/lib/me.ts';
import { useMutationHandlers } from '~/lib/mutations.ts';
import type { Task } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { formatDuration, parseDuration } from './duration.ts';
import { ShareBar } from './ShareBar.tsx';

/** The longest estimate the API takes: a thousand hours. */
const MAX_SECONDS = 3_600_000;

/** Set the estimate, change it, or leave it blank to clear it. */
const EstimateForm = ({ task, onDone }: { task: Task; onDone: () => void }) => {
  const { t } = useTranslation('operation');
  const [length, setLength] = useState(task.timeEstimate ? formatDuration(task.timeEstimate) : '');
  const [tried, setTried] = useState(false);
  const seconds = parseDuration(length);
  const blank = length.trim() === '';

  const problem =
    !blank && seconds === null
      ? t('time-length-invalid', 'Type a length such as 1h 30m, 45m or 1.5h')
      : seconds !== null && seconds > MAX_SECONDS
        ? t('time-estimate-too-long', 'At most 1000 hours')
        : undefined;

  const save = useMutation(
    orpc.tasks.update.mutationOptions(useMutationHandlers([orpc.tasks.key()], onDone)),
  );

  return (
    <InlineForm
      title={t('time-estimate', 'Time estimate')}
      saveLabel={t('save', 'Save')}
      saving={save.isPending}
      onCancel={onDone}
      onSubmit={() => {
        setTried(true);

        if (!problem) save.mutate({ id: task.id, timeEstimate: seconds });
      }}
    >
      <PanelFormRow
        label={t('estimated', 'Estimated')}
        icon={IconHourglass}
        htmlFor="operation-time-estimate"
        error={tried ? problem : undefined}
        hint={t('time-estimate-hint', 'Such as 4h or 1h 30m; blank for none')}
      >
        <Input
          id="operation-time-estimate"
          value={length}
          placeholder="4h"
          autoComplete="off"
          onChange={(event) => setLength(event.target.value)}
        />
      </PanelFormRow>
    </InlineForm>
  );
};

/** What is left of the estimate, or how far past it the logged time is. */
const Remaining = ({ estimate, logged }: { estimate: number; logged: number }) => {
  const { t } = useTranslation('operation');
  const left = estimate - logged;

  if (left < 0) {
    return (
      <span className="text-destructive">
        {t('time-over', '{{time}} over', { time: formatDuration(-left) })}
      </span>
    );
  }

  return (
    <span className="text-muted-foreground">
      {t('time-left', '{{time}} left', { time: formatDuration(left) })}
    </span>
  );
};

/**
 * Logged time against the task's estimate, as Jira's time tracking shows it: the estimate, a bar,
 * and what is left or over. Without one, those who may change the task can set it.
 */
export const TimeEstimate = ({ task, logged }: { task: Task; logged: number }) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const [editing, setEditing] = useState(false);
  const estimate = task.timeEstimate;
  const canEdit = me.can('task.update') && !task.archivedAt;

  if (editing) {
    return (
      <div className="rounded-md border p-3">
        <EstimateForm task={task} onDone={() => setEditing(false)} />
      </div>
    );
  }

  if (estimate === null) {
    return canEdit ? (
      <span className="px-2">
        <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
          <IconHourglass />
          {t('set-time-estimate', 'Set a time estimate')}
        </Button>
      </span>
    ) : null;
  }

  return (
    <div className="flex flex-col gap-1.5 px-2">
      <div className="flex items-center gap-2 text-sm">
        <span className="tabular-nums">
          {t('time-estimated', '{{time}} estimated', { time: formatDuration(estimate) })}
        </span>
        <span className="mr-auto tabular-nums">
          <Remaining estimate={estimate} logged={logged} />
        </span>
        {canEdit && (
          <Button
            variant="ghost"
            size="sm"
            aria-label={t('edit-time-estimate', 'Edit the time estimate')}
            onClick={() => setEditing(true)}
          >
            {t('edit', 'Edit')}
          </Button>
        )}
      </div>
      <ShareBar share={Math.min(100, percent(logged, estimate))} over={logged > estimate} />
    </div>
  );
};
