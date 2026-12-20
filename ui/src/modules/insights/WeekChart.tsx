import {
  ChartContainer,
  ChartLegendContent,
  ChartTooltipContent,
  Skeleton,
  useFormat,
} from 'erxes-ui';
import { lazy, Suspense } from 'react';
import type * as Recharts from 'recharts';

/** A week's Monday, `YYYY-MM-DD`, as a local date, so it shows as that day in any time zone. */
const localDay = (day: string) => new Date(`${day}T12:00:00`);

type Config = Record<string, { label: string; color: string }>;

type ChartProps = {
  weeks: ({ week: string } & Record<string, string | number | null>)[];
  config: Config;
  /** Bars side by side per week, or a line through the weeks. */
  visual: 'bar' | 'line';
  /** How a value reads on the axis and in the tooltip. */
  unit?: (value: number) => string;
};

/** The marks for `config`'s series, drawn by the loaded `recharts`. */
const Series = ({
  recharts,
  weeks,
  config,
  visual,
  unit,
}: ChartProps & { recharts: typeof Recharts }) => {
  const { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, Tooltip, XAxis, YAxis } = recharts;

  const format = useFormat();
  const keys = Object.keys(config);
  const show = unit ?? ((value: number) => format.number(value));
  const margin = { top: 8, right: 8, bottom: 0, left: 0 };

  const axes = [
    <CartesianGrid key="grid" vertical={false} />,
    <XAxis
      key="x"
      dataKey="week"
      tickLine={false}
      axisLine={false}
      interval="preserveStartEnd"
      minTickGap={12}
      tickFormatter={(week: string) => format.date(localDay(week), 'MMM d')}
    />,
    <YAxis
      key="y"
      allowDecimals={false}
      tickLine={false}
      axisLine={false}
      width="auto"
      tickFormatter={show}
    />,
    <Tooltip
      key="tooltip"
      content={
        <ChartTooltipContent
          labelFormatter={(week) =>
            typeof week === 'string' ? format.date(localDay(week), 'MMM d, yyyy') : week
          }
        />
      }
    />,
    keys.length > 1 && <Legend key="legend" content={<ChartLegendContent />} />,
  ];

  return (
    <ChartContainer config={config} className="aspect-auto h-56 w-full">
      {visual === 'bar' ? (
        <BarChart responsive data={weeks} margin={margin}>
          {axes}
          {keys.map((key) => (
            <Bar key={key} dataKey={key} fill={`var(--color-${key})`} radius={2} />
          ))}
        </BarChart>
      ) : (
        <LineChart responsive data={weeks} margin={margin}>
          {axes}
          {keys.map((key) => (
            <Line
              key={key}
              dataKey={key}
              type="monotone"
              stroke={`var(--color-${key})`}
              strokeWidth={2}
              connectNulls
              dot={{ r: 3, fill: `var(--color-${key})` }}
            />
          ))}
        </LineChart>
      )}
    </ChartContainer>
  );
};

const LoadedSeries = lazy(async () => {
  const recharts = await import('recharts');

  return { default: (props: ChartProps) => <Series recharts={recharts} {...props} /> };
});

/** Weekly series as bars or a line; recharts loads with the first chart. */
export const WeekChart = (props: ChartProps) => (
  <Suspense fallback={<Skeleton className="h-56" />}>
    <LoadedSeries {...props} />
  </Suspense>
);
