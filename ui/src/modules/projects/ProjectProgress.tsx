import { useQuery } from '@tanstack/react-query';
import { Tabs } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { MemberLabel } from '~/components/MemberAvatar.tsx';
import { ProgressBreakdown, ProgressChart, ProgressSummary } from '~/components/Progress.tsx';
import { ErrorState } from '~/components/States.tsx';
import { useLive } from '~/lib/live.ts';
import { useMembers } from '~/lib/members.ts';
import type { Project } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { useTeamsById } from '@/tasks/useTasks.ts';

/** Scope, chart and breakdown by assignee or team; a hint while the project has no tasks. */
export const ProjectProgress = ({ project }: { project: Project }) => {
  const { t } = useTranslation('operation');
  const progress = useQuery(orpc.projects.progress.queryOptions({ input: { id: project.id } }));
  const chart = useQuery(orpc.projects.chart.queryOptions({ input: { id: project.id } }));
  const teams = useTeamsById();
  const members = useMembers((progress.data?.byAssignee ?? []).map((row) => row.assigneeId));

  // A task's change anywhere may move the project's scope.
  useLive(['tasks'], [orpc.projects.progress.key(), orpc.projects.chart.key()]);

  if (progress.error) return <ErrorState error={progress.error} />;

  if (!progress.data) return null;

  if (progress.data.total.totalScope === 0) {
    return (
      <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
        {t('no-project-scope', 'No tasks in this project yet. Add tasks to track its progress.')}
      </p>
    );
  }

  return (
    <section aria-labelledby="operation-progress" className="flex flex-col gap-4">
      <h2 id="operation-progress" className="text-sm font-semibold">
        {t('progress', 'Progress')}
      </h2>
      <ProgressSummary progress={progress.data.total} />
      {chart.data && <ProgressChart chart={chart.data} />}
      <Tabs defaultValue="assignees">
        <Tabs.List variant="underline">
          <Tabs.Trigger value="assignees" variant="underline">
            {t('assignees', 'Assignees')}
          </Tabs.Trigger>
          {project.teamIds.length > 1 && (
            <Tabs.Trigger value="teams" variant="underline">
              {t('teams', 'Teams')}
            </Tabs.Trigger>
          )}
        </Tabs.List>
        <Tabs.Content value="assignees" className="mt-3">
          <ProgressBreakdown
            rows={progress.data.byAssignee.map((row) => ({
              key: row.assigneeId ?? 'none',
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
        <Tabs.Content value="teams" className="mt-3">
          <ProgressBreakdown
            rows={progress.data.byTeam.map((row) => ({
              key: row.teamId,
              label: teams.get(row.teamId)?.name ?? '',
              progress: row,
            }))}
          />
        </Tabs.Content>
      </Tabs>
    </section>
  );
};
