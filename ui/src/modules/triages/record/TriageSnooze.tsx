import { IconAlarm, IconAlarmSnooze } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Command, toast } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useMutationHandlers } from '~/lib/mutations.ts';
import type { Triage } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { snoozedUntil } from './triageRecord.ts';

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
 * The menu's snooze choices: until tomorrow or next Monday morning, or awake now when it sleeps.
 * Times are worked out when picked, so a menu left open doesn't snooze into the past.
 */
export const SnoozeItems = ({
  triage,
  run,
}: {
  triage: Triage;
  run: (action: () => void) => () => void;
}) => {
  const { t } = useTranslation('operation');

  const snooze = useMutation(
    orpc.triages.snooze.mutationOptions(
      useMutationHandlers([orpc.triages.key()], () =>
        toast({ title: t('request-snoozed', 'Snooze saved') }),
      ),
    ),
  );

  const until = (date: () => Date | null) => () => snooze.mutate({ id: triage.id, until: date() });

  return (
    <>
      <Command.Item onSelect={run(until(() => morningIn(1)))}>
        <IconAlarmSnooze />
        {t('snooze-tomorrow', 'Snooze until tomorrow')}
      </Command.Item>
      <Command.Item onSelect={run(until(nextMonday))}>
        <IconAlarmSnooze />
        {t('snooze-next-week', 'Snooze until next week')}
      </Command.Item>
      {snoozedUntil(triage, 0) && (
        <Command.Item onSelect={run(until(() => null))}>
          <IconAlarm />
          {t('unsnooze', 'Wake it now')}
        </Command.Item>
      )}
    </>
  );
};
