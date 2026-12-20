import { IconX } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Button, Skeleton, Tabs } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { TimeTotals } from '@/time/TimeTotals.tsx';
import { MemberLabel } from '~/components/MemberAvatar.tsx';
import { ProgressBreakdown, ProgressChart, ProgressSummary } from '~/components/Progress.tsx';
import { ErrorState, RowError } from '~/components/States.tsx';
import { memberName, useMembers } from '~/lib/members.ts';
import type { Cycle, CycleProgress, Progress } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';

/** The focus on the unassigned work. */
const NONE = 'none';

const useProjectNames = (projectIds: string[]) => {
  const projects = useQuery({
    ...orpc.projects.list.queryOptions({ input: { ids: projectIds, limit: 100 } }),
    enabled: projectIds.length > 0,
  });

  return new Map((projects.data?.items ?? []).map((project) => [project.id, project.name]));
};

/** Whose work the report shows, with a way back to everyone's. */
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

/** The summary and chart of whose work is shown; an ended cycle froze no one's chart. */
const Shown = ({ statistics }: { statistics: CycleProgress | undefined }) => {
  const { t } = useTranslation('operation');

  if (!statistics) {
    return (
      <div className="flex flex-col gap-4" aria-busy>
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  return (
    <>
      <ProgressSummary progress={statistics.progress} />
      {statistics.chart ? (
        <ProgressChart chart={statistics.chart} />
      ) : (
        <p className="text-sm text-muted-foreground">
          {t(
            'ended-cycle-member-chart',
            'An ended cycle keeps each person’s totals, not their chart.',
          )}
        </p>
      )}
    </>
  );
};

/** The Projects and Time tabs' panels: progress per project, and time per member. */
const ProjectAndTimeTabs = ({
  cycleId,
  rows,
  projectNames,
}: {
  cycleId: string;
  rows: (Progress & { projectId: string | null })[];
  projectNames: Map<string, string>;
}) => {
  const { t } = useTranslation('operation');

  return (
    <>
      <Tabs.Content value="projects" className="mt-3">
        <ProgressBreakdown
          rows={rows.map((row) => ({
            key: row.projectId ?? NONE,
            label: row.projectId
              ? (projectNames.get(row.projectId) ?? '…')
              : t('no-project', 'No project'),
            progress: row,
          }))}
        />
      </Tabs.Content>
      <Tabs.Content value="time" className="mt-3">
        <TimeTotals
          cycleId={cycleId}
          empty={t('no-time-in-cycle', 'No time logged on this cycle’s tasks yet.')}
        />
      </Tabs.Content>
    </>
  );
};

/**
 * The cycle's progress, chart and breakdowns. Picking an assignee narrows the summary and chart
 * to their work.
 */
export const CycleReport = ({ cycle }: { cycle: Cycle }) => {
  const { t } = useTranslation('operation');
  const [focus, setFocus] = useState<string | null>(null);
  const all = useQuery(orpc.cycles.progress.queryOptions({ input: { id: cycle.id } }));

  const focused = useQuery({
    ...orpc.cycles.progress.queryOptions({
      input: { id: cycle.id, assigneeId: focus === NONE ? null : focus },
    }),
    enabled: focus !== null,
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

  const shown = focus === null ? all.data : focused.data;

  const focusName =
    focus === NONE ? t('unassigned', 'Unassigned') : memberName(members.get(focus ?? ''));

  return (
    <div className="flex flex-col gap-4 p-4">
      {focus && <FocusBar name={focusName || '…'} onClear={() => setFocus(null)} />}
      {focus !== null && focused.error ? (
        <RowError error={focused.error} retry={() => void focused.refetch()} />
      ) : (
        <Shown statistics={shown} />
      )}
      <Tabs defaultValue="assignees">
        <Tabs.List variant="underline">
          <Tabs.Trigger value="assignees" variant="underline">
            {t('assignees', 'Assignees')}
          </Tabs.Trigger>
          <Tabs.Trigger value="projects" variant="underline">
            {t('projects', 'Projects')}
          </Tabs.Trigger>
          <Tabs.Trigger value="time" variant="underline">
            {t('time', 'Time')}
          </Tabs.Trigger>
        </Tabs.List>
        <Tabs.Content value="assignees" className="mt-3">
          <ProgressBreakdown
            selected={focus ?? undefined}
            onSelect={(key) => setFocus(key === focus ? null : key)}
            rows={all.data.progressByMember.map((row) => ({
              key: row.assigneeId ?? NONE,
              label: (
                <MemberLabel
                  id={row.assigneeId}
                  member={row.assigneeId ? members.get(row.assigneeId) : undefined}
                />
              ),
              progress: row,
            }))}
          />
        </Tabs.Content>
        <ProjectAndTimeTabs
          cycleId={cycle.id}
          rows={all.data.progressByProject}
          projectNames={projectNames}
        />
      </Tabs>
    </div>
  );
};
