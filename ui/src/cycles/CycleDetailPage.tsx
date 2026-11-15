import {
  IconPencil,
  IconPlayerPlay,
  IconPlayerStop,
  IconRefresh,
  IconTrash,
} from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  Breadcrumb,
  Button,
  buttonVariants,
  PageContainer,
  PageHeader,
  Skeleton,
  useConfirm,
  useFormat,
} from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { DetailLayout } from '../components/DetailLayout.tsx';
import { ErrorState } from '../components/States.tsx';
import { paths } from '../layout/paths.ts';
import { useLive } from '../lib/live.ts';
import { useMe } from '../lib/me.ts';
import { useMutationHandlers } from '../lib/mutations.ts';
import { useWide } from '../lib/useWide.ts';
import type { Cycle } from '../lib/types.ts';
import { orpc } from '../orpc.ts';
import { TaskBoard } from '../tasks/TasksPage.tsx';
import { CycleEditDialog } from './CycleCreateDialog.tsx';
import { CycleReport } from './CycleReport.tsx';
import { cycleName, CycleState, CycleTiming } from './CycleState.tsx';

/** Edit opens the cycle's name and dates. */
const EditCycle = ({ cycle, wide }: { cycle: Cycle; wide: boolean }) => {
  const { t } = useTranslation('operation');
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        variant="ghost"
        size={wide ? 'default' : 'icon'}
        aria-label={wide ? undefined : t('edit-cycle', 'Edit cycle')}
        onClick={() => setOpen(true)}
      >
        <IconPencil />
        {wide && t('edit', 'Edit')}
      </Button>
      <CycleEditDialog cycle={cycle} open={open} onOpenChange={setOpen} />
    </>
  );
};

/** Edit an open cycle; delete or start an upcoming one, end the active one. Icons on a phone. */
const CycleActions = ({ cycle, name, wide }: { cycle: Cycle; name: string; wide: boolean }) => {
  const { t } = useTranslation('operation');
  const navigate = useNavigate();
  const { confirm } = useConfirm();
  const me = useMe();
  const keys = [orpc.cycles.key(), orpc.tasks.key()];
  const start = useMutation(orpc.cycles.start.mutationOptions(useMutationHandlers(keys)));
  const end = useMutation(orpc.cycles.end.mutationOptions(useMutationHandlers(keys)));

  const remove = useMutation(
    orpc.cycles.remove.mutationOptions(
      useMutationHandlers(keys, () => void navigate(paths.teamCycles(cycle.teamId))),
    ),
  );

  return (
    <>
      {!cycle.isCompleted && me.can('cycle.manage') && <EditCycle cycle={cycle} wide={wide} />}
      {!cycle.isActive && !cycle.isCompleted && me.can('cycle.manage') && (
        <>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('delete-cycle', 'Delete cycle')}
            onClick={() =>
              void confirm({
                message: t(
                  'delete-cycle-confirm',
                  'Delete {{name}}? Its tasks stay, without a cycle.',
                  { name },
                ),
              }).then(() => remove.mutate({ id: cycle.id }))
            }
          >
            <IconTrash />
          </Button>
          <Button
            variant="outline"
            size={wide ? 'default' : 'icon'}
            aria-label={wide ? undefined : t('start-cycle', 'Start now')}
            disabled={start.isPending}
            onClick={() => start.mutate({ id: cycle.id })}
          >
            <IconPlayerPlay />
            {wide && t('start-cycle', 'Start now')}
          </Button>
        </>
      )}
      {cycle.isActive && me.can('cycle.end') && (
        <Button
          variant="outline"
          size={wide ? 'default' : 'icon'}
          aria-label={wide ? undefined : t('end-cycle', 'End cycle')}
          disabled={end.isPending}
          onClick={() =>
            void confirm({
              message: t(
                'end-cycle-confirm',
                'End {{name}}? Its report is frozen and open tasks move to the next cycle.',
                { name },
              ),
            }).then(() => end.mutate({ id: cycle.id }))
          }
        >
          <IconPlayerStop />
          {wide && t('end-cycle', 'End cycle')}
        </Button>
      )}
    </>
  );
};

const CycleView = ({ cycle }: { cycle: Cycle }) => {
  const { t } = useTranslation('operation');
  const format = useFormat();
  const name = cycleName(cycle, t('cycle-number', 'Cycle {{number}}', { number: cycle.number }));
  const wide = useWide();

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <Breadcrumb>
            <Breadcrumb.List>
              <Breadcrumb.Item>
                <Link
                  to={paths.teamCycles(cycle.teamId)}
                  className={buttonVariants({ variant: 'ghost' })}
                >
                  <IconRefresh />
                  {t('cycles', 'Cycles')}
                </Link>
              </Breadcrumb.Item>
              <Breadcrumb.Separator />
              <Breadcrumb.Page>{name}</Breadcrumb.Page>
            </Breadcrumb.List>
          </Breadcrumb>
          <CycleState cycle={cycle} />
          {wide && (
            <span className="text-xs text-muted-foreground tabular-nums">
              {format.date(cycle.startDate)} – {format.date(cycle.endDate)} ·{' '}
              <CycleTiming cycle={cycle} />
            </span>
          )}
        </PageHeader.Start>
        <PageHeader.End>
          <CycleActions cycle={cycle} name={name} wide={wide} />
        </PageHeader.End>
      </PageHeader>
      <DetailLayout
        asideWidth="24rem"
        asideLabel={t('cycle-report', 'Cycle report')}
        aside={<CycleReport cycle={cycle} />}
        main={<TaskBoard teamId={cycle.teamId} cycleId={cycle.id} />}
      />
    </PageContainer>
  );
};

export const CycleDetailPage = () => {
  const { cycleId = '' } = useParams();
  const cycle = useQuery(orpc.cycles.get.queryOptions({ input: { id: cycleId } }));

  useLive(['cycles', 'tasks'], [orpc.cycles.key()]);

  if (cycle.error) {
    return (
      <PageContainer>
        <ErrorState error={cycle.error} retry={() => void cycle.refetch()} />
      </PageContainer>
    );
  }

  if (!cycle.data) {
    return (
      <PageContainer>
        <div className="flex flex-col gap-3 p-4" aria-busy>
          <Skeleton className="h-8 w-1/2" />
          <Skeleton className="h-64 w-full" />
        </div>
      </PageContainer>
    );
  }

  return <CycleView cycle={cycle.data} />;
};
