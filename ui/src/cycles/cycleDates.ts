import { useTranslation } from 'react-i18next';

/** Today at midnight, local time. */
export const today = () => {
  const date = new Date();

  date.setHours(0, 0, 0, 0);

  return date;
};

export const addDays = (date: Date, days: number) => new Date(date.getTime() + days * 86_400_000);

type Dates = { startDate: Date | null; endDate: Date | null };

/**
 * What is wrong with a cycle's dates, as the API would refuse them; null when they are fine.
 * A started cycle may keep its past start; `savedStart` is a saved cycle's (none for a new one).
 */
export const useDateProblem = () => {
  const { t } = useTranslation('operation');

  return ({ startDate, endDate }: Dates, started: boolean, savedStart: Date | null) => {
    if (!startDate || !endDate) return t('cycle-dates-missing', 'Pick both dates.');

    if (startDate > endDate) {
      return t('cycle-dates-invalid', 'The cycle must end on or after the day it starts.');
    }

    const moved = startDate.getTime() !== savedStart?.getTime();

    if (!started && moved && startDate < today()) {
      return t('cycle-start-past', 'A cycle that hasn’t started can’t start in the past.');
    }

    return null;
  };
};
