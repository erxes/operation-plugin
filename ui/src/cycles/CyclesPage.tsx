import { IconPlus, IconRefresh } from '@tabler/icons-react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Badge, Button, PageContainer, PageHeader, Skeleton } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router-dom';
import { ProgressBar } from '../components/Progress.tsx';
import { EmptyState, ErrorState } from '../components/States.tsx';
import { paths } from '../layout/paths.ts';
import { fullDate, percent } from '../lib/format.ts';
import { useLive } from '../lib/live.ts';
import { useMe } from '../lib/me.ts';
import type { Cycle, CycleSummary } from '../lib/types.ts';
import { orpc } from '../orpc.ts';
import { CycleCreateDialog } from './CycleCreateDialog.tsx';

export const cycleName = (cycle: Pick<Cycle, 'name' | 'number'>, fallback: string) =>
  cycle.name || fallback;

export const CycleState = ({ cycle }: { cycle: Cycle }) => {
  const { t } = useTranslation('operation');

  if (cycle.isActive) return <Badge variant="success">{t('cycle-active', 'Active')}</Badge>;

  if (cycle.isCompleted) return <Badge variant="secondary">{t('cycle-ended', 'Ended')}</Badge>;

  return <Badge variant="info">{t('cycle-upcoming', 'Upcoming')}</Badge>;
};

/** A cycle with its dates, state and completed share. */
const CycleRow = ({
  cycle,
  teamId,
  scope,
}: {
  cycle: Cycle;
  teamId: string;
  scope: CycleSummary | undefined;
}) => {
  const { t } = useTranslation('operation');
  const done = percent(scope?.completedScope ?? 0, scope?.totalScope ?? 0);

  return (
    <li className="border-b hover:bg-accent/50">
      <Link
        to={paths.cycle(teamId, cycle.id)}
        className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">
            {cycleName(cycle, t('cycle-number', 'Cycle {{number}}', { number: cycle.number }))}
          </span>
          <span className="text-xs text-muted-foreground">
            {fullDate(cycle.startDate)} – {fullDate(cycle.endDate)}
          </span>
        </span>
        <CycleState cycle={cycle} />
        <span className="flex w-56 items-center gap-3">
          <ProgressBar
            progress={{
              totalScope: scope?.totalScope ?? 0,
              totalStartedScope: scope?.startedScope ?? 0,
              totalCompletedScope: scope?.completedScope ?? 0,
            }}
          />
          <span className="shrink-0 text-right text-xs text-muted-foreground tabular-nums">
            {t('cycle-done', '{{done}}% of {{scope}} points', {
              done,
              scope: scope?.totalScope ?? 0,
            })}
          </span>
        </span>
      </Link>
    </li>
  );
};

/** A team's cycles: the active one first, then upcoming, then ended. */
export const CyclesPage = () => {
  const { t } = useTranslation('operation');
  const { teamId = '' } = useParams();
  const me = useMe();
  const [creating, setCreating] = useState(false);
  const team = useQuery(orpc.teams.get.queryOptions({ input: { id: teamId } }));

  const cycles = useInfiniteQuery(
    orpc.cycles.list.infiniteOptions({
      input: (cursor: string | undefined) => ({ teamId, cursor, limit: 50 }),
      initialPageParam: undefined,
      getNextPageParam: (page) => page.nextCursor ?? undefined,
    }),
  );

  const summaries = useQuery(orpc.cycles.summaries.queryOptions({ input: { teamId } }));
  const scopeOf = new Map((summaries.data ?? []).map((row) => [row.id, row]));
  const list = cycles.data?.pages.flatMap((page) => page.items) ?? [];

  useLive(['cycles', 'tasks'], [orpc.cycles.key()]);

  const newCycle = me.can('cycle.manage') && team.data?.cycleEnabled && (
    <Button onClick={() => setCreating(true)}>
      <IconPlus />
      {t('new-cycle', 'New cycle')}
    </Button>
  );

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <IconRefresh />
          <h1 className="truncate text-sm font-semibold">
            {team.data
              ? t('team-cycles', '{{team}} cycles', { team: team.data.name })
              : t('cycles', 'Cycles')}
          </h1>
        </PageHeader.Start>
        <PageHeader.End>{newCycle}</PageHeader.End>
      </PageHeader>
      {cycles.error ? (
        <ErrorState error={cycles.error} retry={() => void cycles.refetch()} />
      ) : cycles.isPending ? (
        <div className="flex flex-col gap-2 p-3">
          {[0, 1, 2].map((index) => (
            <Skeleton key={index} className="h-14" />
          ))}
        </div>
      ) : team.data && !team.data.cycleEnabled && list.length === 0 ? (
        <EmptyState
          icon={<IconRefresh />}
          title={t('cycles-off', 'Cycles are off for this team')}
          description={t('cycles-off-hint', 'Turn them on in the team settings to plan in cycles.')}
        />
      ) : list.length === 0 ? (
        <EmptyState
          icon={<IconRefresh />}
          title={t('no-cycles', 'No cycles yet')}
          description={t('no-cycles-hint', 'Plan the next two weeks of work as a cycle.')}
          action={newCycle}
        />
      ) : (
        <ul className="min-h-0 flex-1 overflow-y-auto">
          {list.map((cycle) => (
            <CycleRow key={cycle.id} cycle={cycle} teamId={teamId} scope={scopeOf.get(cycle.id)} />
          ))}
          {cycles.hasNextPage && (
            <li className="p-3">
              <Button variant="outline" size="sm" onClick={() => void cycles.fetchNextPage()}>
                {t('load-more', 'Load more')}
              </Button>
            </li>
          )}
        </ul>
      )}
      <CycleCreateDialog teamId={teamId} open={creating} onOpenChange={setCreating} />
    </PageContainer>
  );
};
