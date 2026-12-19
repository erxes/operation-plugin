import { useQuery } from '@tanstack/react-query';
import type { Task } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { useTeamStatuses, useTeamsById } from './useTasks.ts';
import { useTaskSummaries } from './TaskMarks.tsx';

/** Teams, tags, statuses and summaries (sub-tasks, blocked) the rows and cards show. */
export const useRowLookups = (tasks: Task[], teamId: string | undefined) => {
  const teams = useTeamsById();
  const tags = useQuery(orpc.tags.list.queryOptions({ input: {} }));
  const tagsById = new Map((tags.data ?? []).map((tag) => [tag.id, tag]));

  const statuses = useTeamStatuses([
    ...(teamId ? [teamId] : []),
    ...tasks.map((task) => task.teamId),
  ]);

  const summaries = useTaskSummaries(tasks.map((task) => task.id));

  return { teams, tagsById, statuses, summaries };
};
