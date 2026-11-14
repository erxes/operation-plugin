import { IconBriefcase, IconCalendar, IconPlus } from '@tabler/icons-react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Button, PageContainer, PageHeader, Skeleton } from 'erxes-ui';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { PriorityIcon, StatusIcon } from '../components/icons.tsx';
import { SearchField, StatusTypeSelect } from '../components/ListFilters.tsx';
import { MemberAvatar } from '../components/MemberAvatar.tsx';
import { EmptyState, ErrorState } from '../components/States.tsx';
import { paths } from '../layout/paths.ts';
import { shortDate } from '../lib/format.ts';
import { useLive } from '../lib/live.ts';
import { useMe } from '../lib/me.ts';
import { type Member, useMembers } from '../lib/members.ts';
import { type ProjectSummary, STATUS_TYPE_COLORS, STATUS_TYPE_LABELS } from '../lib/types.ts';
import { useWide } from '../lib/useWide.ts';
import { orpc } from '../orpc.ts';
import { useTeamsById } from '../tasks/useTasks.ts';
import { ProjectCreateDialog } from './ProjectCreateDialog.tsx';

/** One project: status, name, teams, status label, priority, target date and lead. */
const ProjectRow = ({
  project,
  lead,
  teamNames,
  wide,
}: {
  project: ProjectSummary;
  lead: Member | undefined;
  teamNames: string;
  wide: boolean;
}) => {
  const { t } = useTranslation('operation');
  const [key, english] = STATUS_TYPE_LABELS[project.status] ?? ['', ''];

  return (
    <li className="border-b hover:bg-accent/50">
      <Link to={paths.project(project.id)} className="flex h-12 items-center gap-3 px-3 text-sm">
        <span className="w-5 shrink-0">
          <StatusIcon type={project.status} color={STATUS_TYPE_COLORS[project.status]} />
        </span>
        <span className="min-w-0 flex-1 truncate font-medium">{project.name}</span>
        {wide && (
          <span className="w-40 min-w-0 shrink-0 truncate text-xs text-muted-foreground">
            {teamNames}
          </span>
        )}
        {wide && (
          <span className="w-28 shrink-0 text-xs text-muted-foreground">{t(key, english)}</span>
        )}
        <span className="w-5 shrink-0">
          <PriorityIcon priority={project.priority} />
        </span>
        {wide && (
          <span className="-mr-2 flex w-24 shrink-0 items-center gap-1 text-xs text-muted-foreground tabular-nums">
            {project.targetDate && (
              <>
                <IconCalendar className="size-3.5" aria-hidden />
                {shortDate(project.targetDate)}
              </>
            )}
          </span>
        )}
        <span className="w-6 shrink-0">
          <MemberAvatar member={lead} />
        </span>
      </Link>
    </li>
  );
};

const ProjectList = ({
  projects,
  wide,
  hasNextPage,
  fetchingNextPage,
  onLoadMore,
}: {
  projects: ProjectSummary[];
  wide: boolean;
  hasNextPage: boolean;
  fetchingNextPage: boolean;
  onLoadMore: () => void;
}) => {
  const { t } = useTranslation('operation');
  const leads = useMembers(projects.map((project) => project.leadId));
  const teamsById = useTeamsById();

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <ul>
        {projects.map((project) => (
          <ProjectRow
            key={project.id}
            project={project}
            lead={project.leadId ? leads.get(project.leadId) : undefined}
            teamNames={project.teamIds
              .map((id) => teamsById.get(id)?.name)
              .filter(Boolean)
              .join(', ')}
            wide={wide}
          />
        ))}
      </ul>
      {hasNextPage && (
        <div className="p-3">
          <Button variant="outline" size="sm" disabled={fetchingNextPage} onClick={onLoadMore}>
            {t('load-more', 'Load more')}
          </Button>
        </div>
      )}
    </div>
  );
};

const useProjects = ({
  teamId,
  search,
  status,
}: {
  teamId: string | undefined;
  search: string;
  status: number | undefined;
}) =>
  useInfiniteQuery(
    orpc.projects.list.infiniteOptions({
      input: (cursor: string | undefined) => ({
        cursor,
        limit: 50,
        search: search || undefined,
        status,
        teamIds: teamId ? [teamId] : undefined,
      }),
      initialPageParam: undefined,
      getNextPageParam: (page) => page.nextCursor ?? undefined,
    }),
  );

const NoProjects = ({ filtered, action }: { filtered: boolean; action: ReactNode }) => {
  const { t } = useTranslation('operation');

  return (
    <EmptyState
      icon={<IconBriefcase />}
      title={
        filtered
          ? t('no-matching-projects', 'No projects match')
          : t('no-projects', 'No projects yet')
      }
      description={
        filtered
          ? t('no-matching-tasks-hint', 'Clear a filter to see more.')
          : t(
              'no-projects-hint',
              'Group related tasks across teams, with a lead and a target date.',
            )
      }
      action={filtered ? undefined : action}
    />
  );
};

/** All projects, or a team's. Active ones first: the API sorts by status. */
export const ProjectsPage = ({ teamId }: { teamId?: string }) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<number | undefined>();
  const [creating, setCreating] = useState(false);

  const team = useQuery({
    ...orpc.teams.get.queryOptions({ input: { id: teamId ?? '' } }),
    enabled: Boolean(teamId),
  });

  const projects = useProjects({ teamId, search, status });
  const list = projects.data?.pages.flatMap((page) => page.items) ?? [];
  const wide = useWide();

  useLive(['projects'], [orpc.projects.key()]);

  const newProject = me.can('project.create') && (
    <Button onClick={() => setCreating(true)}>
      <IconPlus />
      {t('new-project', 'New project')}
    </Button>
  );

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <IconBriefcase />
          <h1 className="truncate text-sm font-semibold">
            {teamId && team.data
              ? t('team-projects', '{{team}} projects', { team: team.data.name })
              : t('projects', 'Projects')}
          </h1>
        </PageHeader.Start>
        <PageHeader.End>{newProject}</PageHeader.End>
      </PageHeader>
      <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
        <SearchField
          label={t('search-projects', 'Search projects')}
          wide={wide}
          value={search}
          onChange={setSearch}
        />
        <StatusTypeSelect value={status} onChange={setStatus} />
      </div>
      {projects.error ? (
        <ErrorState error={projects.error} retry={() => void projects.refetch()} />
      ) : projects.isPending ? (
        <div className="flex flex-col gap-2 p-3" aria-busy>
          {Array.from({ length: 6 }, (_, index) => (
            <Skeleton key={index} className="h-10" />
          ))}
        </div>
      ) : list.length === 0 ? (
        <NoProjects filtered={Boolean(search || status)} action={newProject} />
      ) : (
        <ProjectList
          projects={list}
          wide={wide}
          hasNextPage={projects.hasNextPage}
          fetchingNextPage={projects.isFetchingNextPage}
          onLoadMore={() => void projects.fetchNextPage()}
        />
      )}
      <ProjectCreateDialog open={creating} onOpenChange={setCreating} teamId={teamId} />
    </PageContainer>
  );
};
