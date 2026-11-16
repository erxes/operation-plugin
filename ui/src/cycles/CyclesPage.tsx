import { IconPlus, IconRefresh } from '@tabler/icons-react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Button, PageContainer, PageHeader, Skeleton } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';
import { PageTitle } from '../components/PageTitle.tsx';
import { EmptyState, ErrorState } from '../components/States.tsx';
import { paths } from '../layout/paths.ts';
import { useLive } from '../lib/live.ts';
import { useMe } from '../lib/me.ts';
import { orpc } from '../orpc.ts';
import { CycleCreateDialog } from './CycleCreateDialog.tsx';
import { CycleSections } from './CycleSections.tsx';

/** A team's cycles, every page so far, and how far each got. */
const useTeamCycles = (teamId: string) => {
  const cycles = useInfiniteQuery(
    orpc.cycles.list.infiniteOptions({
      input: (cursor: string | undefined) => ({ teamId, cursor, limit: 50 }),
      initialPageParam: undefined,
      getNextPageParam: (page) => page.nextCursor ?? undefined,
    }),
  );

  const summaries = useQuery(orpc.cycles.summaries.queryOptions({ input: { teamId } }));

  return {
    cycles,
    list: cycles.data?.pages.flatMap((page) => page.items) ?? [],
    scopeOf: new Map((summaries.data ?? []).map((row) => [row.id, row])),
  };
};

/** A team's cycles: the active one first, then upcoming, then ended. */
export const CyclesPage = () => {
  const { t } = useTranslation('operation');
  const { teamId = '' } = useParams();
  const me = useMe();
  const [creating, setCreating] = useState(false);
  const team = useQuery(orpc.teams.get.queryOptions({ input: { id: teamId } }));

  const { cycles, list, scopeOf } = useTeamCycles(teamId);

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
          <PageTitle
            items={[
              {
                label: team.data
                  ? t('team-cycles', '{{team}} cycles', { team: team.data.name })
                  : t('cycles', 'Cycles'),
                to: paths.teamCycles(teamId),
                icon: IconRefresh,
              },
            ]}
          />
        </PageHeader.Start>
        <PageHeader.End>{newCycle}</PageHeader.End>
      </PageHeader>
      {cycles.error ? (
        <ErrorState error={cycles.error} retry={() => void cycles.refetch()} />
      ) : cycles.isPending ? (
        <div className="flex flex-col gap-2 p-3" aria-busy>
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
        <div className="min-h-0 flex-1 overflow-y-auto hide-scroll">
          <CycleSections cycles={list} scopeOf={scopeOf} />
          {cycles.hasNextPage && (
            <div className="p-3">
              <Button
                variant="outline"
                size="sm"
                disabled={cycles.isFetchingNextPage}
                onClick={() => void cycles.fetchNextPage()}
              >
                {t('load-more', 'Load more')}
              </Button>
            </div>
          )}
        </div>
      )}
      <CycleCreateDialog teamId={teamId} open={creating} onOpenChange={setCreating} />
    </PageContainer>
  );
};
