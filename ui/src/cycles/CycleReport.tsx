import { IconX } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Button, Skeleton, Tabs } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { MemberLabel } from '../components/MemberAvatar.tsx';
import { ProgressBreakdown, ProgressChart, ProgressSummary } from '../components/Progress.tsx';
import { ErrorState } from '../components/States.tsx';
import { memberName, useMembers } from '../lib/members.ts';
import type { Cycle } from '../lib/types.ts';
import { orpc } from '../orpc.ts';
import { useTaskSearch } from '../tasks/useTaskSearch.ts';

/** `assignee` in the address: the task list's filter, `none` for unassigned tasks. */
const NONE = 'none';

const useProjectNames = (projectIds: string[]) => {
  const projects = useQuery({
    ...orpc.projects.list.queryOptions({ input: { ids: projectIds, limit: 100 } }),
    enabled: projectIds.length > 0,
  });

  return new Map((projects.data?.items ?? []).map((project) => [project.id, project.name]));
};

/** Whose work the report and the task list show, with a way back to everyone's. */
const FocusBar = ({ name, onClear }: { name: string; onClear: () => void }) => {
  const { t } = useTranslation('operation');

  return (
    <div className="flex items-center gap-2 rounded-md border bg-muted px-3 py-1.5 text-sm">
      <span className="min-w-0 flex-1 truncate">
        {t('cycle-focus', 'Showing {{name}}’s work', { name })}
      </span>
      <Button
        variant="ghost"
        size="icon"
        className="size-7"
        aria-label={t('show-everyone', 'Show everyone’s work')}
        onClick={onClear}
      >
        <IconX className="size-4" />
      </Button>
    </div>
  );
};

/**
 * The cycle's progress, chart and breakdowns. Picking an assignee filters the
 * cycle's task list to them and narrows the summary and chart to their work.
 */
export const CycleReport = ({ cycle }: { cycle: Cycle }) => {
  const { t } = useTranslation('operation');
  const [search, setSearch] = useTaskSearch();
  const focus = search.assignee ?? undefined;
  const all = useQuery(orpc.cycles.progress.queryOptions({ input: { id: cycle.id } }));
  const mine = focus && focus !== NONE ? focus : undefined;

  const focused = useQuery({
    ...orpc.cycles.progress.queryOptions({ input: { id: cycle.id, assigneeId: mine ?? '' } }),
    enabled: Boolean(mine),
  });

  const members = useMembers((all.data?.progressByMember ?? []).map((row) => row.assigneeId));

  const projectNames = useProjectNames(
    (all.data?.progressByProject ?? []).flatMap((row) => row.projectId ?? []),
  );

  if (all.error) return <ErrorState error={all.error} retry={() => void all.refetch()} />;

  if (!all.data) {
    return (
      <div className="flex flex-col gap-4 p-4" aria-busy>
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  const shown = (mine && focused.data) || all.data;

  const focusName =
    focus === NONE ? t('unassigned', 'Unassigned') : memberName(members.get(focus ?? ''));

  return (
    <div className="flex flex-col gap-4 p-4">
      {focus && <FocusBar name={focusName || '…'} onClear={() => setSearch({ assignee: null })} />}
      <ProgressSummary progress={focus === NONE ? all.data.progress : shown.progress} />
      <ProgressChart chart={focus === NONE ? all.data.chart : shown.chart} />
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
            selected={focus}
            onSelect={(key) => setSearch({ assignee: key === focus ? null : key })}
            rows={all.data.progressByMember.map((row) => ({
              key: row.assigneeId ?? NONE,
              label: (
                <MemberLabel member={row.assigneeId ? members.get(row.assigneeId) : undefined} />
              ),
              progress: row,
            }))}
          />
        </Tabs.Content>
        <Tabs.Content value="projects" className="mt-3">
          <ProgressBreakdown
            rows={all.data.progressByProject.map((row) => ({
              key: row.projectId ?? NONE,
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
