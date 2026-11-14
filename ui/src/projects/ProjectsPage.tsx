import { IconBriefcase, IconCalendar, IconPlus, IconSearch } from '@tabler/icons-react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Button, Input, PageContainer, PageHeader, Select, Skeleton } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { PriorityIcon, StatusIcon } from '../components/icons.tsx';
import { MemberAvatar } from '../components/MemberAvatar.tsx';
import { EmptyState, ErrorState } from '../components/States.tsx';
import { paths } from '../layout/paths.ts';
import { shortDate } from '../lib/format.ts';
import { useLive } from '../lib/live.ts';
import { useMe } from '../lib/me.ts';
import { useMembers } from '../lib/members.ts';
import { STATUS_TYPE_COLORS, STATUS_TYPE_LABELS, STATUS_TYPE_ORDER } from '../lib/types.ts';
import { orpc } from '../orpc.ts';
import { ProjectCreateDialog } from './ProjectCreateDialog.tsx';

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
  const projects = useInfiniteQuery(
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
  const list = projects.data?.pages.flatMap((page) => page.items) ?? [];
  const leads = useMembers(list.map((project) => project.leadId));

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
        <label className="relative w-full sm:w-48">
          <span className="sr-only">{t('search-projects', 'Search projects')}</span>
          <IconSearch
            className="pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            className="h-8 pl-8"
            placeholder={t('search-projects', 'Search projects')}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <Select
          value={status ? String(status) : 'all'}
          onValueChange={(value) => setStatus(value === 'all' ? undefined : Number(value))}
        >
          <Select.Trigger className="h-8 w-auto min-w-32" aria-label={t('status', 'Status')}>
            <Select.Value />
          </Select.Trigger>
          <Select.Content>
            <Select.Item value="all">{t('any-status', 'Any status')}</Select.Item>
            {STATUS_TYPE_ORDER.map((type) => {
              const [key, english] = STATUS_TYPE_LABELS[type] ?? ['', ''];

              return (
                <Select.Item key={type} value={String(type)}>
                  {t(key, english)}
                </Select.Item>
              );
            })}
          </Select.Content>
        </Select>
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
        <EmptyState
          icon={<IconBriefcase />}
          title={
            search || status
              ? t('no-matching-projects', 'No projects match')
              : t('no-projects', 'No projects yet')
          }
          description={
            search || status
              ? t('no-matching-tasks-hint', 'Clear a filter to see more.')
              : t(
                  'no-projects-hint',
                  'Group related tasks across teams, with a lead and a target date.',
                )
          }
          action={!search && !status ? newProject : undefined}
        />
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <ul>
            {list.map((project) => {
              const [key, english] = STATUS_TYPE_LABELS[project.status] ?? ['', ''];

              return (
                <li key={project.id} className="border-b hover:bg-accent/50">
                  <Link
                    to={paths.project(project.id)}
                    className="flex h-12 items-center gap-3 px-3 text-sm"
                  >
                    <StatusIcon type={project.status} color={STATUS_TYPE_COLORS[project.status]} />
                    <span className="min-w-0 flex-1 truncate font-medium">{project.name}</span>
                    <span className="hidden w-28 text-xs text-muted-foreground sm:block">
                      {t(key, english)}
                    </span>
                    <PriorityIcon priority={project.priority} />
                    <span className="hidden w-20 items-center gap-1 text-xs text-muted-foreground md:flex">
                      {project.targetDate && (
                        <>
                          <IconCalendar className="size-3.5" aria-hidden />
                          {shortDate(project.targetDate)}
                        </>
                      )}
                    </span>
                    <MemberAvatar
                      member={project.leadId ? leads.get(project.leadId) : undefined}
                      size="xs"
                    />
                  </Link>
                </li>
              );
            })}
          </ul>
          {projects.hasNextPage && (
            <div className="p-3">
              <Button
                variant="outline"
                size="sm"
                disabled={projects.isFetchingNextPage}
                onClick={() => void projects.fetchNextPage()}
              >
                {t('load-more', 'Load more')}
              </Button>
            </div>
          )}
        </div>
      )}
      <ProjectCreateDialog open={creating} onOpenChange={setCreating} teamId={teamId} />
    </PageContainer>
  );
};
