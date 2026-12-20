import { IconChartBar } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import {
  AppBreadcrumb,
  type Crumb,
  IconComponent,
  InfoCard,
  localTimeZone,
  PageContainer,
  PageHeader,
  Select,
  Skeleton,
  toIsoDay,
  useFormat,
} from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Picker } from '~/components/Picker.tsx';
import { EmptyState, ErrorState } from '~/components/States.tsx';
import { paths } from '~/layout/paths.ts';
import type { Insights } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { addDays, mondayOf } from '@/time/week.ts';
import { InsightsAssignees } from './InsightsAssignees.tsx';
import { WeekChart } from './WeekChart.tsx';

const PERIODS = [4, 12, 26, 52] as const;

/** A tile's number with what it counts. */
const Tile = ({ title, hint, value }: { title: string; hint: string; value: string }) => (
  <InfoCard title={title} description={hint}>
    <InfoCard.Content>
      <span className="text-2xl font-semibold tabular-nums">{value}</span>
    </InfoCard.Content>
  </InfoCard>
);

/** The period's totals: created, completed, points a week and the median lead time. */
const Tiles = ({ data }: { data: Insights }) => {
  const { t } = useTranslation('operation');
  const format = useFormat();
  const perWeek = data.totals.completedScope / Math.max(1, data.weeks.length);

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Tile
        title={t('created', 'Created')}
        hint={t('created-hint', 'Tasks made in the period')}
        value={format.number(data.totals.created)}
      />
      <Tile
        title={t('completed', 'Completed')}
        hint={t('completed-hint', 'Tasks moved to a completed status in the period')}
        value={format.number(data.totals.completed)}
      />
      <Tile
        title={t('velocity', 'Velocity')}
        hint={t(
          'velocity-hint',
          'Points completed a week on average; a task without an estimate counts 1',
        )}
        value={format.number(Math.round(perWeek * 10) / 10)}
      />
      <Tile
        title={t('lead-time', 'Lead time')}
        hint={t(
          'lead-time-hint',
          'Days from created to completed: half the completed tasks took less, half more',
        )}
        value={
          data.totals.leadDays === null
            ? '—'
            : t('days-count', '{{count}} d', { count: data.totals.leadDays })
        }
      />
    </div>
  );
};

/** A titled block of the page. */
const Part = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section aria-label={title} className="flex flex-col gap-2">
    <h2 className="text-sm font-medium">{title}</h2>
    {children}
  </section>
);

/** The charts and the assignee table, or why there are none. */
const InsightsBody = ({
  data,
  error,
  retry,
}: {
  data: Insights | undefined;
  error: Error | null;
  retry: () => void;
}) => {
  const { t } = useTranslation('operation');

  if (error) return <ErrorState error={error} retry={retry} />;

  if (!data) {
    return (
      <div className="flex flex-col gap-3" aria-busy>
        <Skeleton className="h-20" />
        <Skeleton className="h-56" />
      </div>
    );
  }

  if (data.totals.created === 0 && data.totals.completed === 0 && data.assignees.length === 0) {
    return (
      <EmptyState
        icon={<IconChartBar />}
        title={t('no-insights', 'Nothing to show for this period')}
        description={t('no-insights-hint', 'Tasks made and completed show here by week.')}
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <Tiles data={data} />
      <Part title={t('created-vs-completed', 'Created and completed')}>
        <WeekChart
          weeks={data.weeks}
          visual="bar"
          config={{
            created: { label: t('created', 'Created'), color: 'var(--chart-2)' },
            completed: { label: t('completed', 'Completed'), color: 'var(--chart-1)' },
          }}
        />
      </Part>
      <div className="grid gap-6 lg:grid-cols-2">
        <Part title={t('velocity', 'Velocity')}>
          <WeekChart
            weeks={data.weeks}
            visual="bar"
            config={{
              completedScope: { label: t('points-completed', 'Points'), color: 'var(--chart-1)' },
            }}
          />
        </Part>
        <Part title={t('lead-time', 'Lead time')}>
          <WeekChart
            weeks={data.weeks}
            visual="line"
            config={{ leadDays: { label: t('lead-time-days', 'Days'), color: 'var(--chart-3)' } }}
          />
        </Part>
      </div>
      {data.assignees.length > 0 && (
        <Part title={t('by-assignee', 'By assignee')}>
          <InsightsAssignees rows={data.assignees} />
        </Part>
      )}
    </div>
  );
};

/** The last few weeks, this one included, and one team or all of them. */
const Filters = ({
  weeks,
  onWeeks,
  teamId,
  onTeam,
}: {
  weeks: number;
  onWeeks: (weeks: number) => void;
  teamId: string | null;
  onTeam: (teamId: string | null) => void;
}) => {
  const { t } = useTranslation('operation');
  const teams = useQuery(orpc.teams.list.queryOptions({ input: {} }));

  const options = (teams.data ?? []).map((team) => ({
    value: team.id,
    label: team.name,
    icon: team.icon ? <IconComponent name={team.icon} /> : undefined,
  }));

  return (
    <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
      <Select value={String(weeks)} onValueChange={(value) => onWeeks(Number(value))}>
        <Select.Trigger className="h-8 w-44" aria-label={t('period', 'Period')}>
          <Select.Value>{t('last-n-weeks', 'Last {{count}} weeks', { count: weeks })}</Select.Value>
        </Select.Trigger>
        <Select.Content>
          {PERIODS.map((count) => (
            <Select.Item key={count} value={String(count)}>
              {t('last-n-weeks', 'Last {{count}} weeks', { count })}
            </Select.Item>
          ))}
        </Select.Content>
      </Select>
      <Picker
        variant="outline"
        className="w-56"
        label={t('team', 'Team')}
        none={t('all-teams', 'All teams')}
        options={options}
        value={teamId}
        onChange={onTeam}
      />
    </div>
  );
};

/**
 * Insights, as Linear's: tasks created against completed per week, velocity, lead time and each
 * assignee's share. In Operation's sidebar, and in core's Reports with `crumbs`.
 */
export const InsightsPage = ({ crumbs = [] }: { crumbs?: Crumb[] }) => {
  const { t } = useTranslation('operation');
  const [today] = useState(() => toIsoDay(new Date()));
  const [weeks, setWeeks] = useState<number>(12);
  const [teamId, setTeamId] = useState<string | null>(null);

  const insights = useQuery(
    orpc.tasks.insights.queryOptions({
      input: {
        from: addDays(mondayOf(today), -7 * (weeks - 1)),
        to: today,
        teamId: teamId ?? undefined,
        timeZone: localTimeZone(),
      },
    }),
  );

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb
            items={[
              ...crumbs,
              { label: t('insights', 'Insights'), to: paths.insights, icon: IconChartBar },
            ]}
          />
        </PageHeader.Start>
      </PageHeader>
      <Filters weeks={weeks} onWeeks={setWeeks} teamId={teamId} onTeam={setTeamId} />
      <div className="min-h-0 flex-1 overflow-auto p-4">
        <InsightsBody
          data={insights.data}
          error={insights.error}
          retry={() => void insights.refetch()}
        />
      </div>
    </PageContainer>
  );
};
