import { useFormat } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import type { Recurrence } from '~/lib/types.ts';

export type Frequency = Recurrence['frequency'];

/** Monday first, as the API counts them (0 Monday to 6 Sunday). */
const WEEKDAY_DATES = [
  '2026-01-05',
  '2026-01-06',
  '2026-01-07',
  '2026-01-08',
  '2026-01-09',
  '2026-01-10',
  '2026-01-11',
];

/** The weekdays' short names in the member's language: Mon, Tue … */
export const useWeekdayNames = () => {
  const format = useFormat();

  return WEEKDAY_DATES.map((day) => format.date(`${day}T12:00:00`, 'EEE'));
};

/** "Every 2 weeks on Mon, Thu · next Dec 28": how a task repeats, in a line. */
export const useRepeatWords = () => {
  const { t } = useTranslation('operation');
  const format = useFormat();
  const weekdays = useWeekdayNames();

  return (repeat: Recurrence) => {
    const { interval: count } = repeat;

    const days = repeat.weekdays.map((day) => weekdays[day]).join(', ');
    const day = Number(repeat.startOn.slice(8, 10));
    const one = count === 1;

    const every = {
      daily: one
        ? t('repeat-every-day', 'Every day')
        : t('repeat-every-n-days', 'Every {{count}} days', { count }),
      weekly: one
        ? t('repeat-every-week', 'Every week on {{days}}', { days })
        : t('repeat-every-n-weeks', 'Every {{count}} weeks on {{days}}', { count, days }),
      monthly: one
        ? t('repeat-every-month', 'Every month on day {{day}}', { day })
        : t('repeat-every-n-months', 'Every {{count}} months on day {{day}}', { count, day }),
    }[repeat.frequency];

    return t('repeat-next', '{{every}} · next {{date}}', {
      every,
      date: format.date(`${repeat.nextOn}T12:00:00`, 'MMM d'),
    });
  };
};
