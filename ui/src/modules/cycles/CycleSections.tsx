import { useFormat, useOpenRecord } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ProgressBar } from '~/components/Progress.tsx';
import { paths } from '~/layout/paths.ts';
import { percent } from '~/lib/format.ts';
import type { Cycle, CycleSummary } from '~/lib/types.ts';
import { useWide } from '~/lib/useWide.ts';
import { plainClick } from '@/tasks/useOpenTask.ts';
import { useCycleDays } from './cycleDates.ts';
import { CycleTiming } from './CycleState.tsx';
import { useCycleName, CYCLE_TYPE } from './record/cycleRecord.ts';

/** A cycle with its dates, how long is left and its completed share; a click opens it in the panel. */
const CycleRow = ({
  cycle,
  scope,
  wide,
}: {
  cycle: Cycle;
  /** Its scope; `null` without tasks, `undefined` until the summaries load. */
  scope: CycleSummary | null | undefined;
  wide: boolean;
}) => {
  const { t } = useTranslation('operation');
  const nameOf = useCycleName();
  const format = useFormat();
  const { days } = useCycleDays();
  const { open } = useOpenRecord();
  const total = scope?.totalScope ?? 0;
  const done = percent(scope?.completedScope ?? 0, total);

  return (
    <li className="border-b last:border-b-0 hover:bg-accent/50">
      <Link
        to={paths.cycle(cycle.id)}
        onClick={(event) => {
          if (!plainClick(event)) return;

          event.preventDefault();
          open({ contentType: CYCLE_TYPE, contentId: cycle.id });
        }}
        className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2.5 text-sm"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{nameOf(cycle)}</span>
          <span className="text-xs text-muted-foreground tabular-nums">
            {days &&
              `${format.date(days.toLocal(cycle.startDate))} – ${format.date(days.toLocal(cycle.endDate))}`}
          </span>
        </span>
        <span className="w-28 shrink-0 text-xs text-muted-foreground">
          <CycleTiming cycle={cycle} />
        </span>
        <span className={wide ? 'flex w-56 items-center gap-3' : 'flex w-full items-center gap-3'}>
          {scope !== undefined && (
            <>
              <ProgressBar
                progress={{
                  totalScope: total,
                  totalStartedScope: scope?.startedScope ?? 0,
                  totalCompletedScope: scope?.completedScope ?? 0,
                }}
              />
              <span className="shrink-0 text-right text-xs text-muted-foreground tabular-nums">
                {t('cycle-done', '{{done}}% of {{scope}} points', { done, scope: total })}
              </span>
            </>
          )}
        </span>
      </Link>
    </li>
  );
};

const start = (cycle: Cycle) => new Date(cycle.startDate).getTime();

const Section = ({
  title,
  cycles,
  scopeOf,
}: {
  title: string;
  cycles: Cycle[];
  scopeOf: Map<string, CycleSummary> | undefined;
}) => {
  const wide = useWide();

  if (cycles.length === 0) return null;

  return (
    <section aria-label={title}>
      <h2 className="flex items-center gap-2 border-b bg-muted px-3 py-1.5 text-xs font-medium">
        {title}
        <span className="text-muted-foreground tabular-nums">{cycles.length}</span>
      </h2>
      <ul>
        {cycles.map((cycle) => (
          <CycleRow
            key={cycle.id}
            cycle={cycle}
            scope={scopeOf && (scopeOf.get(cycle.id) ?? null)}
            wide={wide}
          />
        ))}
      </ul>
    </section>
  );
};

/** The active cycle, then upcoming ones soonest first, then completed ones latest first. */
export const CycleSections = ({
  cycles,
  scopeOf,
}: {
  cycles: Cycle[];
  scopeOf: Map<string, CycleSummary> | undefined;
}) => {
  const { t } = useTranslation('operation');

  return (
    <>
      <Section
        title={t('cycle-active', 'Active')}
        cycles={cycles.filter((cycle) => cycle.isActive)}
        scopeOf={scopeOf}
      />
      <Section
        title={t('cycle-upcoming', 'Upcoming')}
        cycles={cycles
          .filter((cycle) => !cycle.isActive && !cycle.isCompleted)
          .toSorted((a, b) => start(a) - start(b))}
        scopeOf={scopeOf}
      />
      <Section
        title={t('cycle-completed', 'Completed')}
        cycles={cycles.filter((cycle) => cycle.isCompleted).toSorted((a, b) => start(b) - start(a))}
        scopeOf={scopeOf}
      />
    </>
  );
};
