import { Button, RecordList } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { StatusIcon } from '../components/icons.tsx';
import { useMe } from '../lib/me.ts';
import { STATUS_TYPE_COLORS, STATUS_TYPE_LABELS, type ProjectSummary } from '../lib/types.ts';
import { useWide } from '../lib/useWide.ts';
import { useTeamsById } from '../tasks/useTasks.ts';
import { ProjectRow } from './ProjectRow.tsx';
import type { ProjectListData } from './useProjectList.ts';

/** The projects of each status, in the order the list has them. */
const groupsOf = (projects: ProjectSummary[]) =>
  Map.groupBy(projects, (project) => project.status).entries();

const useStatusLabel = () => {
  const { t } = useTranslation('operation');

  return (status: number) => {
    const [key, english] = STATUS_TYPE_LABELS[status] ?? ['', ''];

    return t(key, english);
  };
};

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

/**
 * The projects grouped by status, each group folding away; status, priority, lead and target date
 * change in place. No checkboxes: projects have no bulk actions.
 */
export const ProjectList = ({ list, showTeams }: { list: ProjectListData; showTeams: boolean }) => {
  const me = useMe();
  const wide = useWide();
  const teamsById = useTeamsById();
  const statusLabel = useStatusLabel();
  const { projects, leads, progressOf } = list;

  const teamNames = (project: ProjectSummary) =>
    showTeams
      ? project.teamIds
          .map((id) => teamsById.get(id)?.name)
          .filter(Boolean)
          .join(', ')
      : null;

  return (
    <RecordList.Provider listId="operation_projects">
      <div className="min-h-0 flex-1 overflow-y-auto hide-scroll">
        <RecordList<ProjectSummary>
          selectable={false}
          groups={[...groupsOf(projects)].map(([status, rows]) => ({
            id: String(status),
            label: statusLabel(status),
            icon: <StatusIcon type={status} color={STATUS_TYPE_COLORS[status]} />,
            rows,
          }))}
          rowId={(project) => project.id}
          rowLabel={(project) => project.name}
          renderRow={(project) => (
            <ProjectRow
              project={project}
              lead={project.leadId ? leads.get(project.leadId) : undefined}
              teamNames={teamNames(project)}
              progress={progressOf.get(project.id)}
              wide={wide}
              canEdit={me.can('project.update')}
            />
          )}
        />
        <LoadMore list={list} />
      </div>
    </RecordList.Provider>
  );
};
