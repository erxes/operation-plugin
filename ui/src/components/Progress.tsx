import { ColorMark } from './ColorMark.tsx';
import { cn, toIsoDay, useFormat } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { percent } from '../lib/format.ts';
import type { Progress, ProgressChart as Chart } from '../lib/types.ts';

const STARTED = '#F59E0B';
const COMPLETED = '#16A34A';

const ProgressSegment = ({ value, color }: { value: number; color: string }) => {
  const cssVariables: Record<`--${string}`, string> = {
    '--bar-width': `${value}%`,
    '--item-color': color,
  };

  return <span aria-hidden className="w-(--bar-width) bg-(--item-color)" style={cssVariables} />;
};

/** Completed and started scope as one bar, completed first. */
export const ProgressBar = ({ progress }: { progress: Progress }) => {
  const { t } = useTranslation('operation');
  const done = percent(progress.totalCompletedScope, progress.totalScope);
  const started = percent(progress.totalStartedScope, progress.totalScope);

  return (
    // Two segments, so not a native <progress>; the text says the same for screen readers.
    <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-muted">
      <ProgressSegment value={done} color={COMPLETED} />
      <ProgressSegment value={started} color={STARTED} />
      <span className="sr-only">
        {t('progress-text', '{{done}}% completed, {{started}}% started', { done, started })}
      </span>
    </div>
  );
};

/** Scope, started and completed, as three figures and a bar. */
export const ProgressSummary = ({ progress }: { progress: Progress }) => {
  const { t } = useTranslation('operation');

  const figures = [
    { label: t('scope', 'Scope'), value: progress.totalScope, color: undefined },
    {
      label: t('started', 'Started'),
      value: progress.totalStartedScope,
      color: STARTED,
    },
    {
      label: t('completed', 'Completed'),
      value: progress.totalCompletedScope,
      color: COMPLETED,
    },
  ];

  return (
    <div className="flex flex-col gap-3">
      <dl className="grid grid-cols-3 gap-2">
        {figures.map((figure) => (
          <div key={figure.label} className="flex flex-col gap-0.5">
            <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
              {figure.color && <ColorMark className="size-2 rounded-full" color={figure.color} />}
              {figure.label}
            </dt>
            <dd className="text-lg font-semibold tabular-nums">
              {figure.value}
              {figure.color && (
                <span className="ml-1 text-xs font-normal text-muted-foreground">
                  {percent(figure.value, progress.totalScope)}%
                </span>
              )}
            </dd>
          </div>
        ))}
      </dl>
      <ProgressBar progress={progress} />
    </div>
  );
};

const WIDTH = 640;
const HEIGHT = 160;

// The labels sit outside the SVG, so only room for the stroke at the top and bottom.
const PAD = { top: 4, right: 0, bottom: 2, left: 0 };

type Day = Chart['chartData'][number];

/** Lines and areas, scaled to the SVG's viewBox; the lines stop at the last day in `drawn`. */
const ChartPlot = ({
  days,
  drawn,
  totalScope,
}: {
  days: Day[];
  drawn: Day[];
  totalScope: number;
}) => {
  const top = Math.max(totalScope, ...days.map((day) => day.started + day.completed), 1);

  const x = (index: number) =>
    PAD.left +
    (days.length === 1 ? 0 : (index / (days.length - 1)) * (WIDTH - PAD.left - PAD.right));

  const y = (value: number) => PAD.top + (1 - value / top) * (HEIGHT - PAD.top - PAD.bottom);

  const line = (value: (day: Day) => number) =>
    drawn.map((day, index) => `${index ? 'L' : 'M'}${x(index)},${y(value(day))}`).join(' ');

  const area = (value: (day: Day) => number) =>
    `${line(value)} L${x(drawn.length - 1)},${y(0)} L${x(0)},${y(0)} Z`;

  return (
    // Stretched to the width; strokes keep their size and the labels are text.
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      preserveAspectRatio="none"
      className="w-full text-muted-foreground"
      height={HEIGHT}
      aria-hidden
    >
      <line
        x1={0}
        x2={WIDTH}
        y1={y(totalScope)}
        y2={y(totalScope)}
        stroke="currentColor"
        strokeOpacity={0.5}
        strokeDasharray="4 4"
        vectorEffect="non-scaling-stroke"
      />
      <line
        x1={0}
        x2={WIDTH}
        y1={y(0)}
        y2={y(0)}
        stroke="currentColor"
        strokeOpacity={0.2}
        vectorEffect="non-scaling-stroke"
      />
      {drawn.length > 0 && (
        <>
          <path d={area((day) => day.started + day.completed)} fill={STARTED} fillOpacity={0.18} />
          <path
            d={line((day) => day.started + day.completed)}
            fill="none"
            stroke={STARTED}
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
          />
          <path d={area((day) => day.completed)} fill={COMPLETED} fillOpacity={0.22} />
          <path
            d={line((day) => day.completed)}
            fill="none"
            stroke={COMPLETED}
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
          />
        </>
      )}
      {drawn.length > 0 && drawn.length < days.length && (
        // Today, where the lines stop.
        <line
          x1={x(drawn.length - 1)}
          x2={x(drawn.length - 1)}
          y1={0}
          y2={HEIGHT}
          stroke="currentColor"
          strokeOpacity={0.35}
          strokeDasharray="2 3"
          vectorEffect="non-scaling-stroke"
        />
      )}
    </svg>
  );
};

const ChartLegend = () => {
  const { t } = useTranslation('operation');

  return (
    <figcaption className="flex gap-4 text-xs text-muted-foreground">
      <span className="flex items-center gap-1.5">
        <ColorMark className="h-0.5 w-3" color={STARTED} />
        {t('started', 'Started')}
      </span>
      <span className="flex items-center gap-1.5">
        <ColorMark className="h-0.5 w-3" color={COMPLETED} />
        {t('completed', 'Completed')}
      </span>
      <span className="flex items-center gap-1.5">
        <svg width="12" height="1" aria-hidden>
          <line x1="0" x2="12" y1="0.5" y2="0.5" stroke="currentColor" strokeDasharray="3 3" />
        </svg>
        {t('scope', 'Scope')}
      </span>
    </figcaption>
  );
};

/**
 * Cumulative started and completed scope per day, under the total scope
 * line. Plain SVG: the chart is small and core-ui shares no chart library.
 */
export const ProgressChart = ({ chart }: { chart: Chart }) => {
  const { t } = useTranslation('operation');
  const format = useFormat();
  const [today] = useState(() => toIsoDay(new Date()));
  const days = chart.chartData;

  if (!days.length) return null;

  // The axis spans the whole period; the lines stop at today, as the days after haven't happened.
  const drawn = days.filter((day) => day.date <= today);

  const labels = [0, Math.floor((days.length - 1) / 2), days.length - 1].filter(
    (index, position, all) => all.indexOf(index) === position,
  );

  const last = drawn.at(-1);

  return (
    <figure className="flex flex-col gap-2">
      <p className="sr-only">
        {t('chart-summary', '{{completed}} of {{scope}} points completed, {{started}} started', {
          completed: last?.completed ?? 0,
          started: last?.started ?? 0,
          scope: chart.totalScope,
        })}
      </p>
      <span className="text-xs text-muted-foreground tabular-nums">
        {t('scope-points', '{{count}} points in scope', { count: chart.totalScope })}
      </span>
      <ChartPlot days={days} drawn={drawn} totalScope={chart.totalScope} />
      <div className="flex justify-between text-xs text-muted-foreground tabular-nums" aria-hidden>
        {labels.map((index) => (
          <span key={index}>{format.date(`${days[index]?.date}T00:00:00`, 'MMM d')}</span>
        ))}
      </div>
      <ChartLegend />
    </figure>
  );
};

const BreakdownRow = ({ label, progress }: { label: React.ReactNode; progress: Progress }) => (
  <>
    <span className="min-w-0 flex-1 truncate text-left">{label}</span>
    <span className="w-24 shrink-0">
      <ProgressBar progress={progress} />
    </span>
    <span className="w-12 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
      {percent(progress.totalCompletedScope, progress.totalScope)}%
    </span>
  </>
);

/**
 * One row per assignee, team or project: name, bar, completed share. With
 * `onSelect`, each row is a toggle button and `selected` is the pressed one.
 */
export const ProgressBreakdown = ({
  rows,
  selected,
  onSelect,
}: {
  rows: { key: string; label: React.ReactNode; progress: Progress }[];
  selected?: string;
  onSelect?: (key: string) => void;
}) => (
  <ul className={onSelect ? 'flex flex-col gap-1' : 'flex flex-col gap-3'}>
    {rows.map((row) =>
      onSelect ? (
        <li key={row.key}>
          <button
            type="button"
            aria-pressed={selected === row.key}
            onClick={() => onSelect(row.key)}
            className={cn(
              'flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-sm hover:bg-accent/50',
              selected === row.key && 'bg-accent',
            )}
          >
            <BreakdownRow label={row.label} progress={row.progress} />
          </button>
        </li>
      ) : (
        <li key={row.key} className="flex items-center gap-3 text-sm">
          <BreakdownRow label={row.label} progress={row.progress} />
        </li>
      ),
    )}
  </ul>
);
