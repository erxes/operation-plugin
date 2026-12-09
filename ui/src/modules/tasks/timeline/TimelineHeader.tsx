import { cn, useFormat } from 'erxes-ui';
import { dayInside, dayWidthOf, type Tick, ticksOf, type TimelineWindow } from './timelineScale.ts';

/** How a header cell names its date: by year or month on top, by day, week or month below. */
const useLabels = (window: TimelineWindow) => {
  const { date } = useFormat();

  return {
    top: (day: Date) => date(day, window.scale === 'months' ? 'yyyy' : 'MMM yyyy'),
    bottom: (day: Date) => {
      if (window.scale === 'months') return date(day, 'MMM');

      return date(day, window.scale === 'weeks' ? 'd' : 'EEEEE d');
    },
  };
};

const Cell = ({
  tick,
  dayWidth,
  label,
  strong,
}: {
  tick: Tick;
  dayWidth: number;
  label: string;
  strong?: boolean;
}) => {
  const cssVariables: Record<`--${string}`, string> = {
    '--cell-left': `${tick.offset * dayWidth}px`,
    '--cell-width': `${tick.days * dayWidth}px`,
  };

  return (
    <div
      className={cn(
        'absolute inset-y-0 left-(--cell-left) w-(--cell-width) overflow-hidden truncate border-l px-1.5 text-xs leading-6',
        strong ? 'font-medium text-foreground' : 'text-muted-foreground',
      )}
      style={cssVariables}
    >
      {label}
    </div>
  );
};

/** Where today's line meets the header: a dot on its lower edge. */
const TodayDot = ({ left }: { left: number }) => {
  const cssVariables: Record<`--${string}`, string> = { '--today-left': `${left - 3}px` };

  return (
    <span
      aria-hidden
      className="absolute -bottom-1 left-(--today-left) z-10 size-1.5 rounded-full bg-primary"
      style={cssVariables}
    />
  );
};

/** The calendar over the bars: months (or years) on top, then days, weeks or months. */
export const TimelineHeader = ({
  window,
  today,
}: {
  window: TimelineWindow;
  /** Days into the window. */
  today: number;
}) => {
  const labels = useLabels(window);
  const ticks = ticksOf(window);
  const dayWidth = dayWidthOf(window.scale);

  return (
    <div className="relative h-12 w-(--track-width) shrink-0">
      <div className="relative h-6 border-b">
        {ticks.top.map((tick) => (
          <Cell
            key={tick.key}
            tick={tick}
            dayWidth={dayWidth}
            label={labels.top(tick.date)}
            strong
          />
        ))}
      </div>
      <div className="relative h-6">
        {ticks.bottom.map((tick) => (
          <Cell key={tick.key} tick={tick} dayWidth={dayWidth} label={labels.bottom(tick.date)} />
        ))}
        {dayInside(window, today) && <TodayDot left={(today + 0.5) * dayWidth} />}
      </div>
    </div>
  );
};

/** A band or a line down the grid, `left` pixels in. */
const Mark = ({ left, width, className }: { left: number; width: number; className: string }) => {
  const cssVariables: Record<`--${string}`, string> = {
    '--mark-left': `${left}px`,
    '--mark-width': `${width}px`,
  };

  return (
    <div
      className={cn('absolute inset-y-0 left-(--mark-left) w-(--mark-width)', className)}
      style={cssVariables}
    />
  );
};

/** Lines down the whole grid: weekends on the day scale, today, and the project's due date. */
export const TimelineMarks = ({
  window,
  today,
  due,
}: {
  window: TimelineWindow;
  /** Days into the window; outside it, no line. */
  today: number;
  due: number | null;
}) => {
  const dayWidth = dayWidthOf(window.scale);

  const weekends =
    window.scale === 'days'
      ? ticksOf(window).bottom.filter((tick) => tick.date.getDay() % 6 === 0)
      : [];

  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-y-0 left-(--label-width) w-(--track-width)"
    >
      {weekends.map((tick) => (
        <Mark
          key={tick.key}
          left={tick.offset * dayWidth}
          width={dayWidth}
          className="bg-muted/60"
        />
      ))}
      {dayInside(window, due) && (
        <Mark
          left={(due + 1) * dayWidth}
          width={1}
          className="border-l border-dashed border-muted-foreground/50"
        />
      )}
      {dayInside(window, today) && (
        <Mark left={(today + 0.5) * dayWidth} width={1} className="bg-primary/50" />
      )}
    </div>
  );
};
