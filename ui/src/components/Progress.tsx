import { useTranslation } from 'react-i18next';
import { percent, shortDate } from '../lib/format.ts';
import type { Progress, ProgressChart as Chart } from '../lib/types.ts';

const STARTED = '#F59E0B';
const COMPLETED = '#16A34A';

/** Completed and started scope as one bar, completed first. */
export const ProgressBar = ({ progress }: { progress: Progress }) => {
  const { t } = useTranslation('operation');
  const done = percent(progress.totalCompletedScope, progress.totalScope);
  const started = percent(progress.totalStartedScope, progress.totalScope);

  return (
    // Two segments, so not a native <progress>; the text says the same for screen readers.
    <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-muted">
      <span aria-hidden style={{ width: `${done}%`, background: COMPLETED }} />
      <span aria-hidden style={{ width: `${started}%`, background: STARTED }} />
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
              {figure.color && (
                <span className="size-2 rounded-full" style={{ background: figure.color }} />
              )}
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

/**
 * Cumulative started and completed scope per day, under the total scope
 * line. Plain SVG: the chart is small and core-ui shares no chart library.
 */
export const ProgressChart = ({ chart }: { chart: Chart }) => {
  const { t } = useTranslation('operation');
  const days = chart.chartData;

  if (!days.length) return null;

  const top = Math.max(chart.totalScope, ...days.map((day) => day.started + day.completed), 1);
  const x = (index: number) =>
    PAD.left +
    (days.length === 1 ? 0 : (index / (days.length - 1)) * (WIDTH - PAD.left - PAD.right));
  const y = (value: number) => PAD.top + (1 - value / top) * (HEIGHT - PAD.top - PAD.bottom);
  const line = (value: (day: (typeof days)[number]) => number) =>
    days.map((day, index) => `${index ? 'L' : 'M'}${x(index)},${y(value(day))}`).join(' ');
  const area = (value: (day: (typeof days)[number]) => number) =>
    `${line(value)} L${x(days.length - 1)},${y(0)} L${x(0)},${y(0)} Z`;
  const labels = [0, Math.floor((days.length - 1) / 2), days.length - 1].filter(
    (index, position, all) => all.indexOf(index) === position,
  );
  const last = days.at(-1);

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
      {/* Stretched to the width; strokes keep their size and the labels are text. */}
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        preserveAspectRatio="none"
        className="w-full text-muted-foreground"
        style={{ height: HEIGHT }}
        aria-hidden
      >
        <line
          x1={0}
          x2={WIDTH}
          y1={y(chart.totalScope)}
          y2={y(chart.totalScope)}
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
      </svg>
      <div className="flex justify-between text-xs text-muted-foreground tabular-nums" aria-hidden>
        {labels.map((index) => (
          <span key={index}>{shortDate(`${days[index]?.date}T00:00:00`)}</span>
        ))}
      </div>
      <figcaption className="flex gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-3" style={{ background: STARTED }} />
          {t('started', 'Started')}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-3" style={{ background: COMPLETED }} />
          {t('completed', 'Completed')}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3 border-t border-dashed" style={{ borderColor: 'currentColor' }} />
          {t('scope', 'Scope')}
        </span>
      </figcaption>
    </figure>
  );
};

/** One row per assignee, team or project: name, bar, completed share. */
export const ProgressBreakdown = ({
  rows,
}: {
  rows: { key: string; label: React.ReactNode; progress: Progress }[];
}) => (
  <ul className="flex flex-col gap-3">
    {rows.map((row) => (
      <li
        key={row.key}
        className="grid items-center gap-3 text-sm"
        style={{ gridTemplateColumns: 'minmax(0, 1fr) 6rem 3rem' }}
      >
        <span className="min-w-0 truncate">{row.label}</span>
        <ProgressBar progress={row.progress} />
        <span className="text-right text-xs text-muted-foreground tabular-nums">
          {percent(row.progress.totalCompletedScope, row.progress.totalScope)}%
        </span>
      </li>
    ))}
  </ul>
);
