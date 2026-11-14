import { IconPlayerPlay, IconPlayerStop, IconRefresh, IconTrash } from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  Breadcrumb,
  Button,
  buttonVariants,
  PageContainer,
  PageHeader,
  Tabs,
  useConfirm,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { MemberLabel } from '../components/MemberAvatar.tsx';
import { ProgressBreakdown, ProgressChart, ProgressSummary } from '../components/Progress.tsx';
import { DetailLayout } from '../components/DetailLayout.tsx';
import { ErrorState, Loading } from '../components/States.tsx';
import { paths } from '../layout/paths.ts';
import { fullDate } from '../lib/format.ts';
import { useLive } from '../lib/live.ts';
import { useMe } from '../lib/me.ts';
import { useMembers } from '../lib/members.ts';
import { useMutationHandlers } from '../lib/mutations.ts';
import type { Cycle } from '../lib/types.ts';
import { orpc } from '../orpc.ts';
import { TaskBoard } from '../tasks/TasksPage.tsx';
import { cycleName, CycleState } from './CyclesPage.tsx';

const Report = ({ cycle }: { cycle: Cycle }) => {
  const { t } = useTranslation('operation');
  const stats = useQuery(orpc.cycles.progress.queryOptions({ input: { id: cycle.id } }));
  const members = useMembers((stats.data?.progressByMember ?? []).map((row) => row.assigneeId));
  const projectIds = (stats.data?.progressByProject ?? []).flatMap((row) => row.projectId ?? []);

  const projects = useQuery({
    ...orpc.projects.list.queryOptions({ input: { ids: projectIds, limit: 100 } }),
    enabled: projectIds.length > 0,
  });

  const projectNames = new Map(
    (projects.data?.items ?? []).map((project) => [project.id, project.name]),
  );

  if (stats.error) return <ErrorState error={stats.error} />;

  if (!stats.data) return null;

  return (
    <div className="flex flex-col gap-4 p-4">
      <ProgressSummary progress={stats.data.progress} />
      <ProgressChart chart={stats.data.chart} />
      <Tabs defaultValue="assignees">
        <Tabs.List variant="underline">
          <Tabs.Trigger value="assignees" variant="underline">
            {t('assignees', 'Assignees')}
          </Tabs.Trigger>
          <Tabs.Trigger value="projects" variant="underline">
            {t('projects', 'Projects')}
          </Tabs.Trigger>
        </Tabs.List>
        <Tabs.Content value="assignees" className="mt-3">
          <ProgressBreakdown
            rows={stats.data.progressByMember.map((row) => ({
              key: row.assigneeId ?? 'none',
              label: (
                <MemberLabel member={row.assigneeId ? members.get(row.assigneeId) : undefined} />
              ),
              progress: row,
            }))}
          />
        </Tabs.Content>
        <Tabs.Content value="projects" className="mt-3">
          <ProgressBreakdown
            rows={stats.data.progressByProject.map((row) => ({
              key: row.projectId ?? 'none',
              label: row.projectId
                ? (projectNames.get(row.projectId) ?? '…')
                : t('no-project', 'No project'),
              progress: row,
            }))}
          />
        </Tabs.Content>
      </Tabs>
    </div>
  );
};

/** Delete or start an upcoming cycle, end the active one. */
const CycleActions = ({ cycle, name }: { cycle: Cycle; name: string }) => {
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
            disabled={start.isPending}
            onClick={() => start.mutate({ id: cycle.id })}
          >
            <IconPlayerPlay />
            {t('start-cycle', 'Start now')}
          </Button>
        </>
      )}
      {cycle.isActive && me.can('cycle.end') && (
        <Button
          variant="outline"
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
          {t('end-cycle', 'End cycle')}
        </Button>
      )}
    </>
  );
};

const CycleView = ({ cycle }: { cycle: Cycle }) => {
  const { t } = useTranslation('operation');
  const name = cycleName(cycle, t('cycle-number', 'Cycle {{number}}', { number: cycle.number }));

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
          <span className="hidden text-xs text-muted-foreground md:inline">
            {fullDate(cycle.startDate)} – {fullDate(cycle.endDate)}
          </span>
        </PageHeader.Start>
        <PageHeader.End>
          <CycleActions cycle={cycle} name={name} />
        </PageHeader.End>
      </PageHeader>
      <DetailLayout
        asideWidth="24rem"
        asideLabel={t('cycle-report', 'Cycle report')}
        aside={<Report cycle={cycle} />}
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
        <Loading />
      </PageContainer>
    );
  }

  return <CycleView cycle={cycle.data} />;
};
