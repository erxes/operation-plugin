import { IconPlus, IconRefresh } from '@tabler/icons-react';
import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';
import { Badge, Button, Dialog, Input, Label, PageContainer, PageHeader, Skeleton } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { DateField } from '../components/pickers.tsx';
import { EmptyState, ErrorState } from '../components/States.tsx';
import { paths } from '../layout/paths.ts';
import { fullDate, percent } from '../lib/format.ts';
import { useLive } from '../lib/live.ts';
import { useMe } from '../lib/me.ts';
import { useMutationHandlers } from '../lib/mutations.ts';
import type { Cycle } from '../lib/types.ts';
import { orpc } from '../orpc.ts';

export const cycleName = (cycle: Pick<Cycle, 'name' | 'number'>, fallback: string) =>
  cycle.name || fallback;

export const CycleState = ({ cycle }: { cycle: Cycle }) => {
  const { t } = useTranslation('operation');

  if (cycle.isActive) return <Badge variant="success">{t('cycle-active', 'Active')}</Badge>;
  if (cycle.isCompleted) return <Badge variant="secondary">{t('cycle-ended', 'Ended')}</Badge>;

  return <Badge variant="info">{t('cycle-upcoming', 'Upcoming')}</Badge>;
};

const today = () => {
  const date = new Date();

  date.setHours(0, 0, 0, 0);

  return date;
};

const addDays = (date: Date, days: number) => new Date(date.getTime() + days * 86_400_000);

const CreateDialog = ({
  teamId,
  open,
  onOpenChange,
}: {
  teamId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) => {
  const { t } = useTranslation('operation');
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [startDate, setStartDate] = useState<Date | null>(today);
  const [endDate, setEndDate] = useState<Date | null>(() => addDays(today(), 13));
  const create = useMutation(
    orpc.cycles.create.mutationOptions(useMutationHandlers([orpc.cycles.key()])),
  );
  const valid = startDate && endDate && startDate <= endDate;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <Dialog.Content className="max-w-md">
        <Dialog.Header>
          <Dialog.Title>{t('new-cycle', 'New cycle')}</Dialog.Title>
          <Dialog.Description>
            {t(
              'new-cycle-hint',
              'A cycle is a fixed stretch of work. Open tasks move to the next one when it ends.',
            )}
          </Dialog.Description>
        </Dialog.Header>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!startDate || !endDate || !valid) return;
            create.mutate(
              { teamId, name: name.trim() || undefined, startDate, endDate },
              {
                onSuccess: (cycle) => {
                  onOpenChange(false);
                  void navigate(paths.cycle(teamId, cycle.id));
                },
              },
            );
          }}
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor="cycle-name">{t('name-optional', 'Name (optional)')}</Label>
            <Input
              id="cycle-name"
              maxLength={200}
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={t('cycle-name-hint', 'Numbered when left blank')}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium">{t('starts', 'Starts')}</span>
              <DateField
                variant="outline"
                value={startDate}
                onChange={setStartDate}
                placeholder={t('start-date', 'Start date')}
              />
            </div>
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium">{t('ends', 'Ends')}</span>
              <DateField
                variant="outline"
                value={endDate}
                onChange={setEndDate}
                placeholder={t('end-date', 'End date')}
              />
            </div>
          </div>
          {startDate && endDate && !valid && (
            <p className="text-sm text-destructive" role="alert">
              {t('cycle-dates-invalid', 'The cycle must end on or after the day it starts.')}
            </p>
          )}
          <Dialog.Footer>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              {t('cancel', 'Cancel')}
            </Button>
            <Button type="submit" disabled={!valid || create.isPending}>
              {t('create-cycle', 'Create cycle')}
            </Button>
          </Dialog.Footer>
        </form>
      </Dialog.Content>
    </Dialog>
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
          {list.map((cycle) => {
            const scope = scopeOf.get(cycle.id);
            const done = percent(scope?.completedScope ?? 0, scope?.totalScope ?? 0);

            return (
              <li key={cycle.id} className="border-b hover:bg-accent/50">
                <Link
                  to={paths.cycle(teamId, cycle.id)}
                  className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">
                      {cycleName(
                        cycle,
                        t('cycle-number', 'Cycle {{number}}', { number: cycle.number }),
                      )}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {fullDate(cycle.startDate)} – {fullDate(cycle.endDate)}
                    </span>
                  </span>
                  <CycleState cycle={cycle} />
                  <span className="w-28 text-right text-xs text-muted-foreground tabular-nums">
                    {t('cycle-done', '{{done}}% of {{scope}} points', {
                      done,
                      scope: scope?.totalScope ?? 0,
                    })}
                  </span>
                </Link>
              </li>
            );
          })}
          {cycles.hasNextPage && (
            <li className="p-3">
              <Button variant="outline" size="sm" onClick={() => void cycles.fetchNextPage()}>
                {t('load-more', 'Load more')}
              </Button>
            </li>
          )}
        </ul>
      )}
      <CreateDialog teamId={teamId} open={creating} onOpenChange={setCreating} />
    </PageContainer>
  );
};
