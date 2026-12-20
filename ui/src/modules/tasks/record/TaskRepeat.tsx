import { IconCalendarDue, IconCalendarEvent, IconRepeat } from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  Button,
  DateField,
  Input,
  PanelField,
  PanelFormRow,
  Select,
  ToggleGroup,
  toIsoDay,
} from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { InlineForm } from '~/components/InlineForm.tsx';
import { useLive } from '~/lib/live.ts';
import { useMutationHandlers } from '~/lib/mutations.ts';
import type { Recurrence, Task } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { type Frequency, useRepeatWords, useWeekdayNames } from './repeatWords.ts';

const FREQUENCIES: Frequency[] = ['daily', 'weekly', 'monthly'];

/** 0 Monday to 6 Sunday, as the API counts them. */
const weekdayOf = (day: string) => (new Date(`${day}T12:00:00`).getDay() + 6) % 7;

/** A whole number from a field, or the fallback when it holds none. */
const wholeOr = (text: string, fallback: number | null) => {
  const number = Number.parseInt(text, 10);

  return Number.isFinite(number) ? number : fallback;
};

/** The days of the week a weekly repeat falls on. */
const WeekdayRow = ({
  weekdays,
  onWeekdays,
}: {
  weekdays: string[];
  onWeekdays: (weekdays: string[]) => void;
}) => {
  const { t } = useTranslation('operation');
  const names = useWeekdayNames();

  return (
    <PanelFormRow label={t('repeat-on', 'On')}>
      <ToggleGroup
        multiple
        variant="outline"
        size="sm"
        aria-label={t('repeat-on-days', 'Days of the week')}
        value={weekdays}
        onValueChange={(value) => onWeekdays(value)}
      >
        {names.map((name, index) => (
          <ToggleGroup.Item key={name} value={String(index)} aria-label={name}>
            {name.slice(0, 2)}
          </ToggleGroup.Item>
        ))}
      </ToggleGroup>
    </PanelFormRow>
  );
};

/** How often and on which days: the schedule's own rows. */
const ScheduleRows = ({
  frequency,
  interval,
  weekdays,
  onFrequency,
  onInterval,
  onWeekdays,
}: {
  frequency: Frequency;
  interval: string;
  weekdays: string[];
  onFrequency: (frequency: Frequency) => void;
  onInterval: (interval: string) => void;
  onWeekdays: (weekdays: string[]) => void;
}) => {
  const { t } = useTranslation('operation');

  const labels = {
    daily: t('repeat-daily', 'Daily'),
    weekly: t('repeat-weekly', 'Weekly'),
    monthly: t('repeat-monthly', 'Monthly'),
  };

  const units = {
    daily: t('repeat-unit-days', 'days'),
    weekly: t('repeat-unit-weeks', 'weeks'),
    monthly: t('repeat-unit-months', 'months'),
  };

  return (
    <>
      <PanelFormRow label={t('repeats', 'Repeats')} icon={IconRepeat}>
        <Select
          value={frequency}
          onValueChange={(value) => {
            const picked = FREQUENCIES.find((each) => each === value);

            if (picked) onFrequency(picked);
          }}
        >
          <Select.Trigger className="h-8 w-full">
            <Select.Value>{labels[frequency]}</Select.Value>
          </Select.Trigger>
          <Select.Content>
            {FREQUENCIES.map((each) => (
              <Select.Item key={each} value={each}>
                {labels[each]}
              </Select.Item>
            ))}
          </Select.Content>
        </Select>
      </PanelFormRow>
      <PanelFormRow label={t('repeat-every', 'Every')} htmlFor="operation-repeat-interval">
        <span className="flex items-center gap-2">
          <Input
            id="operation-repeat-interval"
            type="number"
            min={1}
            max={365}
            className="h-8 w-20"
            value={interval}
            onChange={(event) => onInterval(event.target.value)}
          />
          <span className="text-sm text-muted-foreground">{units[frequency]}</span>
        </span>
      </PanelFormRow>
      {frequency === 'weekly' && <WeekdayRow weekdays={weekdays} onWeekdays={onWeekdays} />}
    </>
  );
};

/** Make a task repeat, or change how it does. */
const RepeatForm = ({
  task,
  current,
  onDone,
}: {
  task: Task;
  current: Recurrence | null;
  onDone: () => void;
}) => {
  const { t } = useTranslation('operation');
  const [today] = useState(() => toIsoDay(new Date()));
  const [frequency, setFrequency] = useState<Frequency>(current?.frequency ?? 'weekly');
  const [interval, setInterval] = useState(String(current?.interval ?? 1));
  const [startOn, setStartOn] = useState(current?.startOn ?? today);

  const [weekdays, setWeekdays] = useState<string[]>(() =>
    (current?.weekdays.length ? current.weekdays : [weekdayOf(startOn)]).map(String),
  );

  const [due, setDue] = useState(
    current?.dueAfterDays === null || !current ? '' : String(current.dueAfterDays),
  );

  const save = useMutation(
    orpc.tasks.repeat.mutationOptions(useMutationHandlers([orpc.tasks.key()], onDone)),
  );

  return (
    <InlineForm
      title={
        current ? t('edit-repeat', 'Change how it repeats') : t('make-repeat', 'Repeat this task')
      }
      saveLabel={t('save', 'Save')}
      saving={save.isPending}
      onCancel={onDone}
      onSubmit={() =>
        save.mutate({
          id: task.id,
          frequency,
          interval: Math.min(365, Math.max(1, wholeOr(interval, 1) ?? 1)),
          weekdays: frequency === 'weekly' ? weekdays.map(Number).toSorted((a, b) => a - b) : [],
          startOn,
          dueAfterDays: due.trim() ? Math.min(365, Math.max(0, wholeOr(due, 0) ?? 0)) : null,
        })
      }
    >
      <ScheduleRows
        frequency={frequency}
        interval={interval}
        weekdays={weekdays}
        onFrequency={setFrequency}
        onInterval={setInterval}
        onWeekdays={(value) => setWeekdays(value.length ? value : weekdays)}
      />
      <PanelFormRow label={t('repeat-starts', 'Starts')} icon={IconCalendarEvent}>
        <DateField
          aria-label={t('repeat-starts', 'Starts')}
          variant="input"
          value={startOn}
          onSave={(day) => setStartOn(day ?? today)}
        />
      </PanelFormRow>
      <PanelFormRow
        label={t('repeat-due', 'Due after')}
        icon={IconCalendarDue}
        htmlFor="operation-repeat-due"
        hint={t('repeat-due-hint', 'Days from each copy to its due date; blank for none')}
      >
        <Input
          id="operation-repeat-due"
          type="number"
          min={0}
          max={365}
          className="h-8 w-20"
          value={due}
          onChange={(event) => setDue(event.target.value)}
        />
      </PanelFormRow>
    </InlineForm>
  );
};

/**
 * Whether the task repeats, as Linear's recurring issues do: how often and the next copy's day,
 * with the form to set it up, change it or stop it.
 */
export const TaskRepeat = ({ task, disabled }: { task: Task; disabled: boolean }) => {
  const { t } = useTranslation('operation');
  const words = useRepeatWords();
  const [editing, setEditing] = useState(false);
  const query = useQuery(orpc.tasks.recurrence.queryOptions({ input: { id: task.id } }));

  useLive([`task.${task.id}`], [orpc.tasks.recurrence.key()]);

  const stop = useMutation(
    orpc.tasks.stopRepeating.mutationOptions(useMutationHandlers([orpc.tasks.key()])),
  );

  // A sub-task repeats with its parent.
  if (task.parentId) return null;

  const current = query.data ?? null;

  return (
    <>
      <PanelField label={t('repeats', 'Repeats')} icon={IconRepeat}>
        <span className="flex min-h-7 items-center gap-1 px-2 text-sm">
          <span className={current ? 'min-w-0 flex-1' : 'min-w-0 flex-1 text-muted-foreground'}>
            {current ? words(current) : t('no-repeat', 'Does not repeat')}
          </span>
          {!disabled && !editing && (
            <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
              {current ? t('edit', 'Edit') : t('set-up', 'Set up')}
            </Button>
          )}
          {!disabled && current && !editing && (
            <Button variant="ghost" size="sm" onClick={() => stop.mutate({ id: task.id })}>
              {t('stop', 'Stop')}
            </Button>
          )}
        </span>
      </PanelField>
      {editing && (
        <div className="rounded-md border p-3">
          <RepeatForm task={task} current={current} onDone={() => setEditing(false)} />
        </div>
      )}
    </>
  );
};
