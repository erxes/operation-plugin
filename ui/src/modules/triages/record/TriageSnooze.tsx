import { IconAlarm, IconAlarmSnooze } from '@tabler/icons-react';
import { Command, DropdownMenu } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import type { Task } from '~/lib/types.ts';
import { snoozedUntil } from './triageRecord.ts';
import { useTriageDecisions } from './useTriageDecisions.ts';

/** 9 in the morning, `days` from today, in the member's own time. */
const morningIn = (days: number) => {
  const date = new Date();

  date.setDate(date.getDate() + days);
  date.setHours(9, 0, 0, 0);

  return date;
};

/** Next Monday at 9, a week away at most. */
const nextMonday = () => morningIn((8 - new Date().getDay()) % 7 || 7);

/**
 * The snooze choices: until tomorrow or next Monday morning, or awake now when it sleeps. Times
 * are worked out when picked, so a menu left open doesn't snooze into the past.
 */
const useSnoozeChoices = (task: Task) => {
  const { t } = useTranslation('operation');
  const { snooze } = useTriageDecisions(task);

  const until = (date: () => Date | null) => () => snooze.mutate({ id: task.id, until: date() });

  return [
    {
      key: 'tomorrow',
      icon: IconAlarmSnooze,
      label: t('snooze-tomorrow', 'Snooze until tomorrow'),
      pick: until(() => morningIn(1)),
    },
    {
      key: 'week',
      icon: IconAlarmSnooze,
      label: t('snooze-next-week', 'Snooze until next week'),
      pick: until(nextMonday),
    },
    ...(snoozedUntil(task, 0)
      ? [
          {
            key: 'wake',
            icon: IconAlarm,
            label: t('unsnooze', 'Wake it now'),
            pick: until(() => null),
          },
        ]
      : []),
  ];
};

/** The choices in the header's menu. */
export const SnoozeItems = ({
  task,
  run,
}: {
  task: Task;
  run: (action: () => void) => () => void;
}) =>
  useSnoozeChoices(task).map((choice) => (
    <Command.Item key={choice.key} onSelect={run(choice.pick)}>
      <choice.icon />
      {choice.label}
    </Command.Item>
  ));

/** The choices under the triage card's Snooze button. */
export const SnoozeMenuItems = ({ task }: { task: Task }) =>
  useSnoozeChoices(task).map((choice) => (
    <DropdownMenu.Item key={choice.key} onClick={choice.pick}>
      <choice.icon />
      {choice.label}
    </DropdownMenu.Item>
  ));
