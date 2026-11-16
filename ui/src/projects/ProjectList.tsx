import { Button } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { StatusIcon } from '../components/icons.tsx';
import { useMe } from '../lib/me.ts';
import { STATUS_TYPE_COLORS, STATUS_TYPE_LABELS, type ProjectSummary } from '../lib/types.ts';
import { useTeamsById } from '../tasks/useTasks.ts';
import { ProjectListHeader, ProjectRow } from './ProjectRow.tsx';
import type { ProjectView, useProjectList } from './useProjectList.ts';

type List = ReturnType<typeof useProjectList>;

/** Runs of the same status, in the order the list has them. */
const groupsOf = (projects: ProjectSummary[]) =>
  projects.reduce<{ status: number; projects: ProjectSummary[] }[]>((groups, project) => {
    const last = groups.at(-1);

    if (last?.status === project.status) last.projects.push(project);
    else groups.push({ status: project.status, projects: [project] });

    return groups;
  }, []);

const GroupTitle = ({ status, count }: { status: number; count: number }) => {
  const { t } = useTranslation('operation');
  const [key, english] = STATUS_TYPE_LABELS[status] ?? ['', ''];

  return (
    <h2 className="flex h-9 items-center gap-2 border-b bg-muted px-3 text-xs font-medium">
      <StatusIcon type={status} color={STATUS_TYPE_COLORS[status]} />
      {t(key, english)}
      <span className="text-muted-foreground tabular-nums">{count}</span>
    </h2>
  );
};

/** The projects, by status when grouped, with the column header when wide. */
export const ProjectList = ({
  list,
  view,
  wide,
  showTeams,
}: {
  list: List;
  view: ProjectView;
  wide: boolean;
  showTeams: boolean;
}) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const teamsById = useTeamsById();
  const { query, projects, leads, progressOf } = list;

  const statusLabel = (status: number) => {
    const [key, english] = STATUS_TYPE_LABELS[status] ?? ['', ''];

    return t(key, english);
  };

  const rows = (items: ProjectSummary[]) => (
    <ul>
      {items.map((project) => (
        <ProjectRow
          key={project.id}
          project={project}
          lead={project.leadId ? leads.get(project.leadId) : undefined}
          teamNames={
            showTeams
              ? project.teamIds
                  .map((id) => teamsById.get(id)?.name)
                  .filter(Boolean)
                  .join(', ')
              : null
          }
          progress={progressOf.get(project.id)}
          wide={wide}
          canEdit={me.can('project.update')}
        />
      ))}
    </ul>
  );

  return (
    <div className="min-h-0 flex-1 overflow-y-auto hide-scroll">
      {wide && <ProjectListHeader view={view} showTeams={showTeams} />}
      {view.grouped
        ? groupsOf(projects).map((group) => (
            <section key={group.status} aria-label={statusLabel(group.status)}>
              <GroupTitle status={group.status} count={group.projects.length} />
              {rows(group.projects)}
            </section>
          ))
        : rows(projects)}
      {query.hasNextPage && view.sort !== 'lead' && (
        <div className="p-3">
          <Button
            variant="outline"
            size="sm"
            disabled={query.isFetchingNextPage}
            onClick={() => void query.fetchNextPage()}
          >
            {t('load-more', 'Load more')}
          </Button>
        </div>
      )}
    </div>
  );
};
