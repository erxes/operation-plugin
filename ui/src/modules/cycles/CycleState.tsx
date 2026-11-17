import { Badge, useFormat } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import type { Cycle } from '~/lib/types.ts';
import { useCycleDays } from './cycleDates.ts';

export const CycleState = ({ cycle }: { cycle: Pick<Cycle, 'isActive' | 'isCompleted'> }) => {
  const { t } = useTranslation('operation');

  if (cycle.isActive) return <Badge variant="success">{t('cycle-active', 'Active')}</Badge>;

  if (cycle.isCompleted) return <Badge variant="secondary">{t('cycle-ended', 'Ended')}</Badge>;

  return <Badge variant="info">{t('cycle-upcoming', 'Upcoming')}</Badge>;
};

const DAY = 86_400_000;

/** Whole days from `from` to `to`, both days as the date pickers hold them: 0 the same day. */
const daysBetween = (from: Date, to: Date) => Math.round((to.getTime() - from.getTime()) / DAY);

/** "4 days left", "Starts in 3 days", "Ended Nov 2, 2026", counted in the organisation's days. */
export const CycleTiming = ({
  cycle,
}: {
  cycle: Pick<Cycle, 'isActive' | 'isCompleted' | 'startDate' | 'endDate'>;
}) => {
  const { t } = useTranslation('operation');
  const format = useFormat();
  const { days } = useCycleDays();

  if (!days) return null;

  const { today, toLocal } = days;

  if (cycle.isCompleted) {
    return (
      <>{t('cycle-ended-on', 'Ended {{date}}', { date: format.date(toLocal(cycle.endDate)) })}</>
    );
  }

  if (cycle.isActive) {
    const left = Math.max(daysBetween(today, toLocal(cycle.endDate)) + 1, 0);

    return <>{t('cycle-days-left', '{{count}} days left', { count: left })}</>;
  }

  const until = daysBetween(today, toLocal(cycle.startDate));

  return until <= 0 ? (
    <>{t('cycle-starts-today', 'Starts today')}</>
  ) : (
    <>{t('cycle-starts-in', 'Starts in {{count}} days', { count: until })}</>
  );
};
