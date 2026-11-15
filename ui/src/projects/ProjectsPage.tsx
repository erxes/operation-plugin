import { IconBriefcase, IconPlus } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Button, PageContainer, PageHeader, Select, Skeleton, Switch } from 'erxes-ui';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SearchField, StatusTypeSelect } from '../components/ListFilters.tsx';
import { PageTitle } from '../components/PageTitle.tsx';
import { EmptyState, ErrorState } from '../components/States.tsx';
import { paths } from '../layout/paths.ts';
import { useLive } from '../lib/live.ts';
import { useMe } from '../lib/me.ts';
import { useWide } from '../lib/useWide.ts';
import { orpc } from '../orpc.ts';
import { ProjectCreateDialog } from './ProjectCreateDialog.tsx';
import { ProjectList } from './ProjectList.tsx';
import { type ProjectView, SORTS, useProjectList, useProjectView } from './useProjectList.ts';

const SORT_LABELS: Record<(typeof SORTS)[number], [key: string, english: string]> = {
  name: ['name', 'Name'],
  status: ['status', 'Status'],
  priority: ['priority', 'Priority'],
  lead: ['lead', 'Lead'],
  targetDate: ['target-date', 'Target date'],
  progress: ['progress', 'Progress'],
};

/** Search, status, sort and grouping; all of them are in the address. */
const ProjectToolbar = ({ view, wide }: { view: ProjectView; wide: boolean }) => {
  const { t } = useTranslation('operation');

  return (
    <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
      <SearchField
        label={t('search-projects', 'Search projects')}
        wide={wide}
        value={view.search}
        onChange={(q) => view.set({ q: q || null }, { history: 'replace' })}
      />
      <StatusTypeSelect
        value={view.status}
        onChange={(status) => view.set({ status: status ?? null })}
      />
      <Select
        value={view.sort}
        onValueChange={(sort) => {
          const next = SORTS.find((candidate) => candidate === sort);

          if (next) view.set({ sort: next, desc: null });
        }}
      >
        <Select.Trigger className="h-8 w-auto min-w-32" aria-label={t('sort', 'Sort')}>
          <Select.Value />
        </Select.Trigger>
        <Select.Content>
          {SORTS.map((sort) => {
            const [key, english] = SORT_LABELS[sort];

            return (
              <Select.Item key={sort} value={sort}>
                {t('sort-by', 'Sort by {{column}}', { column: t(key, english) })}
              </Select.Item>
            );
          })}
        </Select.Content>
      </Select>
      <div className="flex items-center gap-2">
        <Switch
          id="projects-group"
          checked={view.grouped}
          onCheckedChange={(group) => view.set({ group: group ? 'status' : null })}
        />
        {/* Native label: erxes-ui's Label is an uppercase form caption. */}
        <label htmlFor="projects-group" className="text-xs text-muted-foreground">
          {t('group-by-status', 'Group by status')}
        </label>
      </div>
    </div>
  );
};

const NoProjects = ({
  filtered,
  action,
  onClear,
}: {
  filtered: boolean;
  action: ReactNode;
  onClear: () => void;
}) => {
  const { t } = useTranslation('operation');

  return filtered ? (
    <EmptyState
      icon={<IconBriefcase />}
      title={t('no-matching-projects', 'No projects match')}
      description={t('no-matching-tasks-hint', 'Clear a filter to see more.')}
      action={
        <Button variant="outline" onClick={onClear}>
          {t('clear-filters', 'Clear filters')}
        </Button>
      }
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

/** All projects, or a team's: sortable columns, grouped by status if asked. */
export const ProjectsPage = ({ teamId }: { teamId?: string }) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const [creating, setCreating] = useState(false);
  const view = useProjectView();
  const list = useProjectList(teamId, view);
  const wide = useWide();

  const team = useQuery({
    ...orpc.teams.get.queryOptions({ input: { id: teamId ?? '' } }),
    enabled: Boolean(teamId),
  });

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
          <PageTitle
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
        </PageHeader.Start>
        <PageHeader.End>{newProject}</PageHeader.End>
      </PageHeader>
      <ProjectToolbar view={view} wide={wide} />
      {list.query.error ? (
        <ErrorState error={list.query.error} retry={() => void list.query.refetch()} />
      ) : list.query.isPending ? (
        <ListSkeleton />
      ) : list.projects.length === 0 ? (
        <NoProjects
          filtered={Boolean(view.search || view.status)}
          action={newProject}
          onClear={() => view.set({ q: null, status: null })}
        />
      ) : (
        <ProjectList list={list} view={view} wide={wide} showTeams={!teamId} />
      )}
      <ProjectCreateDialog open={creating} onOpenChange={setCreating} teamId={teamId} />
    </PageContainer>
  );
};
