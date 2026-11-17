import { TZDate } from '@date-fns/tz';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { orpc } from '~/orpc.ts';

export const addDays = (date: Date, days: number) => new Date(date.getTime() + days * 86_400_000);

/**
 * Cycle dates as the organisation's calendar sees them. The API keeps a cycle's dates as the
 * instants its days start, in the time zone set in Settings › General, and checks them there;
 * the date pickers work in the browser's days. `toLocal` shows a saved date as its day,
 * `toInstant` sends a picked day as that day's start.
 */
export type CycleDays = {
  /** The organisation's today, as a date picker holds it. */
  today: Date;
  toLocal: (instant: Date | string) => Date;
  toInstant: (day: Date) => Date;
};

const cycleDays = (timeZone: string): CycleDays => {
  const toLocal = (instant: Date | string) => {
    const day = new TZDate(new Date(instant).getTime(), timeZone);

    return new Date(day.getFullYear(), day.getMonth(), day.getDate());
  };

  const toInstant = (day: Date) =>
    new Date(new TZDate(day.getFullYear(), day.getMonth(), day.getDate(), timeZone).getTime());

  return { today: toLocal(new Date()), toLocal, toInstant };
};

/** The organisation's cycle days, once its time zone has loaded. */
export const useCycleDays = () => {
  const settings = useQuery(orpc.settings.get.queryOptions());
  const timeZone = settings.data?.timezone;

  return { ...settings, days: timeZone ? cycleDays(timeZone) : undefined };
};

type Dates = { startDate: Date | null; endDate: Date | null };

/**
 * What is wrong with a cycle's dates, as the API would refuse them; null when they are fine.
 * The dates are days as the pickers hold them. A started cycle may keep its past start;
 * `savedStart` is a saved cycle's (none for a new one).
 */
export const useDateProblem = (days: CycleDays) => {
  const { t } = useTranslation('operation');

  return ({ startDate, endDate }: Dates, started: boolean, savedStart: Date | null) => {
    if (!startDate || !endDate) return t('cycle-dates-missing', 'Pick both dates.');

    if (startDate > endDate) {
      return t('cycle-dates-invalid', 'The cycle must end on or after the day it starts.');
    }

    const moved = startDate.getTime() !== savedStart?.getTime();

    if (!started && moved && startDate < days.today) {
      return t('cycle-start-past', 'A cycle that hasn’t started can’t start in the past.');
    }

    return null;
  };
};
