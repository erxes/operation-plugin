import {
  IconCalendar,
  IconCalendarDue,
  IconCircleCheck,
  IconClock,
  IconUsersGroup,
} from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import {
  DateField,
  PanelDescriptionField,
  PanelField,
  PanelSection,
  Spinner,
  toast,
  type TRecordSlotProps,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { RecordMeta } from '~/components/RecordMeta.tsx';
import { ErrorState } from '~/components/States.tsx';
import { fromIsoDay, isoDayOf, textOrNull } from '~/lib/format.ts';
import { useMe } from '~/lib/me.ts';
import type { Cycle } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { type CycleDays, useCycleDays, useDateProblem } from '@/cycles/cycleDates.ts';
import { CycleState, CycleTiming } from '@/cycles/CycleState.tsx';
import { useCycle, useCycleSave } from './cycleRecord.ts';

/** Where the cycle stands, its team and its two dates; a date is checked as the API checks it. */
const CycleRows = ({
  cycle,
  days,
  disabled,
}: {
  cycle: Cycle;
  days: CycleDays;
  disabled: boolean;
}) => {
  const { t } = useTranslation('operation');
  const { save } = useCycleSave(cycle.id);
  const problemOf = useDateProblem(days);
  const team = useQuery(orpc.teams.get.queryOptions({ input: { id: cycle.teamId } }));
  const savedStart = days.toLocal(cycle.startDate);
  const savedEnd = days.toLocal(cycle.endDate);

  const move = (dates: { startDate: Date | null; endDate: Date | null }) => {
    const problem = problemOf(dates, cycle.isActive, savedStart);

    if (problem) {
      toast({
        variant: 'destructive',
        title: t('save-failed', 'Could not save'),
        description: problem,
      });

      return;
    }

    const { startDate, endDate } = dates;

    // An unchanged start is left out, so an active cycle's past start passes.
    if (startDate && startDate.getTime() !== savedStart.getTime()) {
      save({ startDate: days.toInstant(startDate) });
    } else if (endDate && endDate.getTime() !== savedEnd.getTime()) {
      save({ endDate: days.toInstant(endDate) });
    }
  };

  return (
    <PanelSection title={t('general', 'General')} nested>
      <PanelField label={t('state', 'State')} icon={IconCircleCheck} cell={false}>
        <span className="flex min-h-7 items-center gap-2 px-2">
          <CycleState cycle={cycle} />
        </span>
      </PanelField>
      <PanelField label={t('timing', 'Timing')} icon={IconClock}>
        <span className="flex min-h-7 items-center px-2 text-muted-foreground">
          <CycleTiming cycle={cycle} />
        </span>
      </PanelField>
      <PanelField label={t('team', 'Team')} icon={IconUsersGroup}>
        <span className="flex min-h-7 items-center truncate px-2">{team.data?.name ?? '…'}</span>
      </PanelField>
      <PanelField label={t('starts', 'Starts')} icon={IconCalendar}>
        <DateField
          aria-label={t('start-date', 'Start date')}
          variant="cell"
          disabled={disabled}
          value={isoDayOf(savedStart)}
          onSave={(day) => move({ startDate: fromIsoDay(day), endDate: savedEnd })}
          placeholder={t('start-date', 'Start date')}
        />
      </PanelField>
      <PanelField label={t('ends', 'Ends')} icon={IconCalendarDue}>
        <DateField
          aria-label={t('end-date', 'End date')}
          variant="cell"
          disabled={disabled}
          value={isoDayOf(savedEnd)}
          onSave={(day) => move({ startDate: savedStart, endDate: fromIsoDay(day) })}
          placeholder={t('end-date', 'End date')}
        />
      </PanelField>
    </PanelSection>
  );
};

/** The Detail tab: the cycle's state, dates and description. An ended cycle doesn't change. */
export const CycleDetail = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const cycle = useCycle(contentId);
  const settings = useCycleDays();
  const { save } = useCycleSave(contentId);

  if (cycle.error) return <ErrorState error={cycle.error} retry={() => void cycle.refetch()} />;

  if (settings.error) {
    return <ErrorState error={settings.error} retry={() => void settings.refetch()} />;
  }

  if (!cycle.data || !settings.days) return <Spinner />;

  const disabled = cycle.data.isCompleted || !me.can('cycle.manage');

  return (
    <div className="flex flex-col gap-4 p-3">
      <CycleRows cycle={cycle.data} days={settings.days} disabled={disabled} />
      <PanelDescriptionField
        label={t('description', 'Description')}
        value={cycle.data.description ?? ''}
        scope={`operation-cycle.${cycle.data.id}.description`}
        readonly={disabled}
        onSave={(description) => save({ description: textOrNull(description) })}
      />
      <RecordMeta
        createdBy={null}
        createdAt={cycle.data.createdAt}
        updatedAt={cycle.data.updatedAt}
      />
    </div>
  );
};
