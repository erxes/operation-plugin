import { Button } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { StatusIcon } from '../components/icons.tsx';
import { useMe } from '../lib/me.ts';
import { STATUS_TYPE_COLORS, STATUS_TYPE_LABELS, type ProjectSummary } from '../lib/types.ts';
import { useWide } from '../lib/useWide.ts';
import { useTeamsById } from '../tasks/useTasks.ts';
import { ProjectRow } from './ProjectRow.tsx';
import type { ProjectListData } from './useProjectList.ts';

/** Runs of the same status, in the order the list has them. */
const groupsOf = (projects: ProjectSummary[]) =>
  projects.reduce<{ status: number; projects: ProjectSummary[] }[]>((groups, project) => {
    const last = groups.at(-1);

    if (last?.status === project.status) last.projects.push(project);
    else groups.push({ status: project.status, projects: [project] });

    return groups;
  }, []);

const useStatusLabel = () => {
  const { t } = useTranslation('operation');

  return (status: number) => {
    const [key, english] = STATUS_TYPE_LABELS[status] ?? ['', ''];

    return t(key, english);
  };
};

const GroupTitle = ({ status, count }: { status: number; count: number }) => (
  <h2 className="sticky top-0 z-10 flex h-9 items-center gap-2 border-b bg-muted px-3 text-xs font-medium">
    <StatusIcon type={status} color={STATUS_TYPE_COLORS[status]} />
    {useStatusLabel()(status)}
    <span className="text-muted-foreground tabular-nums">{count}</span>
  </h2>
);

/** "Load more" under a list, while the API has more pages. */
const LoadMore = ({ list }: { list: ProjectListData }) => {
  const { t } = useTranslation('operation');
  const { query } = list;

  if (!query.hasNextPage || !list.paged) return null;

  return (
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
  );
};

/** The projects grouped by status; status, priority, lead and target date change in place. */
export const ProjectList = ({ list, showTeams }: { list: ProjectListData; showTeams: boolean }) => {
  const me = useMe();
  const wide = useWide();
  const teamsById = useTeamsById();
  const statusLabel = useStatusLabel();
  const { projects, leads, progressOf } = list;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto hide-scroll">
      {groupsOf(projects).map((group) => (
        <section key={group.status} aria-label={statusLabel(group.status)}>
          <GroupTitle status={group.status} count={group.projects.length} />
          <ul>
            {group.projects.map((project) => (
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
        </section>
      ))}
      <LoadMore list={list} />
    </div>
  );
};
