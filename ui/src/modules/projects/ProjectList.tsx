import { IconChevronDown, IconChevronRight } from '@tabler/icons-react';
import { Button, RecordList, stored } from 'erxes-ui';
import { useAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { StatusIcon } from '~/components/icons.tsx';
import { ScrollMore } from '~/components/ScrollMore.tsx';
import { useMe } from '~/lib/me.ts';
import {
  STATUS_TYPE_COLORS,
  STATUS_TYPE_LABELS,
  STATUS_TYPES,
  type ProjectSummary,
} from '~/lib/types.ts';
import { useWide } from '~/lib/useWide.ts';
import { useTeamsById } from '@/tasks/useTasks.ts';
import { ProjectRow } from './ProjectRow.tsx';
import { type ProjectCounts, useProjectList, useProjectSort } from './useProjectList.ts';

/** The groups folded away, kept in this browser; a folded group loads nothing. */
const foldedGroups = stored({
  key: 'erxes:operation:folded-project-groups',
  schema: z.array(z.number().int()).max(20),
  initial: [],
});

/** The groups in the API's status order: in progress first, cancelled last. */
const GROUPS = [
  STATUS_TYPES.started,
  STATUS_TYPES.unstarted,
  STATUS_TYPES.backlog,
  STATUS_TYPES.completed,
  STATUS_TYPES.cancelled,
];

type Props = { teamId: string | undefined; showTeams: boolean };

/**
 * A status group: a sticky header that folds it away, with how many projects match in all, and
 * its own projects loaded a page at a time as the list scrolls, as the tasks list does. Status,
 * priority, lead and target date change in place.
 */
const GroupSection = ({
  status,
  total,
  teamId,
  showTeams,
}: Props & { status: number; total: number }) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const wide = useWide();
  const teamsById = useTeamsById();
  const [folded, setFolded] = useAtom(foldedGroups);
  const open = !folded.includes(status);

  const { query, projects, leads, progressOf } = useProjectList(teamId, false, {
    status,
    enabled: open,
  });

  const [key, english] = STATUS_TYPE_LABELS[status] ?? ['', ''];
  const label = t(key, english);
  const panelId = `operation-projects-${status}`;

  // A project whose status just changed leaves its group before the lists refetch.
  const rows = projects.filter((project) => project.status === status);

  const teamNames = (project: ProjectSummary) =>
    showTeams
      ? project.teamIds
          .map((id) => teamsById.get(id)?.name)
          .filter(Boolean)
          .join(', ')
      : null;

  return (
    <section aria-label={label}>
      <div className="sticky top-0 z-10 flex h-9 items-center gap-1 border-b bg-muted px-2 text-xs font-medium">
        <Button
          variant="ghost"
          size="sm"
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          onClick={() =>
            setFolded((each) => (open ? [...each, status] : each.filter((s) => s !== status)))
          }
        >
          {open ? <IconChevronDown aria-hidden /> : <IconChevronRight aria-hidden />}
          <StatusIcon type={status} color={STATUS_TYPE_COLORS[status]} />
          {label}
          <span className="text-muted-foreground tabular-nums">{total}</span>
        </Button>
      </div>
      {open && (
        <div id={panelId}>
          <RecordList<ProjectSummary>
            selectable={false}
            grouped={false}
            groups={[{ id: String(status), label, rows }]}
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
          <ScrollMore query={query} pending={query.isPending} />
        </div>
      )}
    </section>
  );
};

/**
 * The projects grouped by status, each group folding away and loading its own projects as it
 * scrolls, so every status shows from the start. No checkboxes: projects have no bulk actions.
 */
export const ProjectList = ({ counts, ...props }: Props & { counts: ProjectCounts }) => {
  const { sort, descending } = useProjectSort();
  const totals = new Map(counts?.statusCounts.map((row) => [row.status, row.count]));
  // Ordered by status and flipped: cancelled first.
  const order = sort === 'status' && descending ? GROUPS.toReversed() : GROUPS;

  return (
    <RecordList.Provider listId="operation_projects">
      <div className="min-h-0 flex-1 overflow-y-auto hide-scroll">
        {order
          .filter((status) => (totals.get(status) ?? 0) > 0)
          .map((status) => (
            <GroupSection key={status} status={status} total={totals.get(status) ?? 0} {...props} />
          ))}
      </div>
    </RecordList.Provider>
  );
};
