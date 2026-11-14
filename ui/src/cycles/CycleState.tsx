import { Badge } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { fullDate } from '../lib/format.ts';
import type { Cycle } from '../lib/types.ts';

export const cycleName = (cycle: Pick<Cycle, 'name' | 'number'>, fallback: string) =>
  cycle.name || fallback;

export const CycleState = ({ cycle }: { cycle: Pick<Cycle, 'isActive' | 'isCompleted'> }) => {
  const { t } = useTranslation('operation');

  if (cycle.isActive) return <Badge variant="success">{t('cycle-active', 'Active')}</Badge>;

  if (cycle.isCompleted) return <Badge variant="secondary">{t('cycle-ended', 'Ended')}</Badge>;

  return <Badge variant="info">{t('cycle-upcoming', 'Upcoming')}</Badge>;
};

const DAY = 86_400_000;

/** Whole days from today to `date`'s day: 0 today, 1 tomorrow. */
const daysUntil = (date: Date | string) => {
  const start = new Date();
  const end = new Date(date);

  start.setHours(0, 0, 0, 0);
  end.setHours(0, 0, 0, 0);

  return Math.round((end.getTime() - start.getTime()) / DAY);
};

/** "4 days left", "Starts in 3 days", "Ended Nov 2, 2026". */
export const CycleTiming = ({
  cycle,
}: {
  cycle: Pick<Cycle, 'isActive' | 'isCompleted' | 'startDate' | 'endDate'>;
}) => {
  const { t } = useTranslation('operation');

  if (cycle.isCompleted) {
    return <>{t('cycle-ended-on', 'Ended {{date}}', { date: fullDate(cycle.endDate) })}</>;
  }

  if (cycle.isActive) {
    const left = Math.max(daysUntil(cycle.endDate) + 1, 0);

    return <>{t('cycle-days-left', '{{count}} days left', { count: left })}</>;
  }

  const until = daysUntil(cycle.startDate);

  return until <= 0 ? (
    <>{t('cycle-starts-today', 'Starts today')}</>
  ) : (
    <>{t('cycle-starts-in', 'Starts in {{count}} days', { count: until })}</>
  );
};
