import { IconBriefcase, IconPlus } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import {
  AppBreadcrumb,
  Button,
  DisplayMenu,
  ListFilter,
  PageContainer,
  PageHeader,
  Skeleton,
  useListDisplay,
  useListFilterParams,
  useOpenRecord,
  ViewBar,
} from 'erxes-ui';
import { contactSearchQueries, memberQueries } from '@erxes/core-contract/client';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { OrderMenu } from '~/components/OrderMenu.tsx';
import { EmptyState, ErrorState } from '~/components/States.tsx';
import { paths } from '~/layout/paths.ts';
import { useLive } from '~/lib/live.ts';
import { useMe } from '~/lib/me.ts';
import { orpc } from '~/orpc.ts';
import { ProjectList } from './ProjectList.tsx';
import { ProjectsTable } from './ProjectsTable.tsx';
import { ProjectsTransfer } from './ProjectsTransfer.tsx';
import { PROJECT_TYPE } from './record/projectRecord.ts';
import { useProjectFields } from './useProjectFields.ts';
import { SORTS, useProjectCounts, useProjectList, useProjectSort } from './useProjectList.ts';

/** The list's name for its filter bar and Display menu, kept per browser. */
const LIST = 'operation-projects';

/** A list grouped by status, or one table. */
const DISPLAYS = ['list', 'table'] as const;

const SORT_LABELS: Record<(typeof SORTS)[number], [key: string, english: string]> = {
  status: ['status', 'Status'],
  name: ['name', 'Name'],
  priority: ['priority', 'Priority'],
  lead: ['lead', 'Lead'],
  targetDate: ['target-date', 'Target date'],
  progress: ['progress', 'Progress'],
};

/** The order, before the Display menu, and its direction. */
const SortMenu = () => {
  const { t } = useTranslation('operation');
  const { sort, descending, setSort, flip } = useProjectSort();

  return (
    <OrderMenu
      value={sort}
      options={SORTS.map((each) => {
        const [key, english] = SORT_LABELS[each];

        return { value: each, label: t(key, english) };
      })}
      onChange={setSort}
      descending={descending}
      onDirection={(next) => {
        if (next !== descending) flip();
      }}
    />
  );
};

const NoProjects = ({ filtered, action }: { filtered: boolean; action: ReactNode }) => {
  const { t } = useTranslation('operation');

  return filtered ? (
    <EmptyState
      icon={<IconBriefcase />}
      title={t('no-matching-projects', 'No projects match')}
      description={t('no-matching-tasks-hint', 'Change or clear a filter in the bar above.')}
    />
  ) : (
    <EmptyState
      icon={<IconBriefcase />}
      title={t('no-projects', 'No projects yet')}
      description={t(
        'no-projects-hint',
        'Group related tasks across teams, with a lead and a target date.',
      )}
      action={action}
    />
  );
};

const ListSkeleton = () => (
  <div className="flex flex-col gap-2 p-3" aria-busy>
    {Array.from({ length: 6 }, (_, index) => (
      <Skeleton key={index} className="h-10" />
    ))}
  </div>
);

/** The projects in the chosen display, or why there are none. */
const ProjectsView = ({
  teamId,
  table,
  action,
}: {
  teamId: string | undefined;
  table: boolean;
  action: ReactNode;
}) => {
  const bar = useListFilterParams();
  // Each list group loads its own projects; the table loads them all in one order.
  const list = useProjectList(teamId, false, { enabled: table });
  const counts = useProjectCounts(teamId);
  const shown = table ? list.query : counts;
  const showTeams = !teamId;

  if (shown.error) return <ErrorState error={shown.error} retry={() => void shown.refetch()} />;

  if (shown.isPending) return <ListSkeleton />;

  if (table ? list.projects.length === 0 : !counts.data?.totalCount) {
    return <NoProjects filtered={Boolean(bar.filter || bar.search)} action={action} />;
  }

  return table ? (
    <ProjectsTable list={list} showTeams={showTeams} />
  ) : (
    <ProjectList counts={counts.data} teamId={teamId} showTeams={showTeams} />
  );
};

/** The page title: the team's projects, or all of them. */
const ProjectsTitle = ({ teamId }: { teamId?: string }) => {
  const { t } = useTranslation('operation');

  const team = useQuery({
    ...orpc.teams.get.queryOptions({ input: { id: teamId ?? '' } }),
    enabled: Boolean(teamId),
  });

  return (
    <AppBreadcrumb
      items={[
        {
          label:
            teamId && team.data
              ? t('team-projects', '{{team}} projects', { team: team.data.name })
              : t('projects', 'Projects'),
          to: teamId ? paths.teamProjects(teamId) : paths.projects,
          icon: IconBriefcase,
        },
      ]}
    />
  );
};

/**
 * All projects, or a team's, under core's list bar: grouped by status or as a table. The filter,
 * search and order are in the address; each project opens in core's panel.
 */
export const ProjectsPage = ({ teamId }: { teamId?: string }) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const { openNew } = useOpenRecord();
  const [display] = useListDisplay(LIST, DISPLAYS);
  const table = display === 'table';
  const counts = useProjectCounts(teamId);
  const fields = useProjectFields(teamId);

  // Task changes move the projects' progress.
  useLive(['projects', 'tasks'], [orpc.projects.key()]);

  const newProject = me.can('project.create') && (
    <Button onClick={() => openNew(PROJECT_TYPE, { teamId })}>
      <IconPlus />
      {t('new-project', 'New project')}
    </Button>
  );

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <ProjectsTitle teamId={teamId} />
        </PageHeader.Start>
        <PageHeader.End>
          <ProjectsTransfer teamId={teamId} name={t('projects', 'Projects')} />
          {newProject}
        </PageHeader.End>
      </PageHeader>
      <div className="flex min-h-0 flex-1 flex-col">
        <ViewBar allLabel={t('all-projects', 'All projects')}>
          <ListFilter
            id={LIST}
            fields={fields}
            members={memberQueries}
            contacts={contactSearchQueries}
            totalCount={counts.data?.totalCount}
            totalCapped={counts.data?.totalCapped}
          >
            {!table && <SortMenu />}
            <DisplayMenu list={LIST} displays={DISPLAYS} />
          </ListFilter>
        </ViewBar>
        <ProjectsView teamId={teamId} table={table} action={newProject} />
      </div>
    </PageContainer>
  );
};
