import { useMutation, useQuery } from '@tanstack/react-query';
import { toast } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useMutationHandlers } from '../lib/mutations.ts';
import type { Task } from '../lib/types.ts';
import { orpc } from '../orpc.ts';

/** Moves a task to another team, keeping its project only where that team works on it. */
export const useTaskMove = (task: Task) => {
  const { t } = useTranslation('operation');
  const teams = useQuery(orpc.teams.list.queryOptions({ input: {} }));

  const project = useQuery({
    ...orpc.projects.get.queryOptions({ input: { id: task.projectId ?? '' } }),
    enabled: Boolean(task.projectId),
  });

  const move = useMutation(
    orpc.tasks.update.mutationOptions(
      useMutationHandlers([orpc.tasks.key()], () => {
        toast({ title: t('task-moved', 'Task moved') });
      }),
    ),
  );

  const moveTo = (teamId: string) => {
    const keepProject = project.data?.teamIds.includes(teamId);

    move.mutate({
      id: task.id,
      teamId,
      projectId: keepProject ? task.projectId : null,
      milestoneId: keepProject ? task.milestoneId : null,
      cycleId: null,
    });
  };

  return {
    teams,
    moveTo,
    pending: move.isPending || Boolean(task.projectId && project.isPending),
  };
};
