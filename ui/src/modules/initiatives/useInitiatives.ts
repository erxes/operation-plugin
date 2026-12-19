import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLive } from '~/lib/live.ts';
import { useMutationHandlers } from '~/lib/mutations.ts';
import { orpc } from '~/orpc.ts';

// Initiatives roll up their projects' tasks and updates, so any of those refetches them.
const TOPICS = ['initiatives', 'projects', 'tasks'];

const keys = () => [orpc.initiatives.key(), orpc.projects.key()];

export const useInitiatives = () => {
  useLive(TOPICS, [orpc.initiatives.key()]);

  return useQuery(orpc.initiatives.list.queryOptions({ input: {} }));
};

export const useInitiative = (id: string) => {
  useLive([...TOPICS, `initiative.${id}`], [orpc.initiatives.key()]);

  return useQuery(orpc.initiatives.get.queryOptions({ input: { id } }));
};

/** The projects in an initiative, its detail page's list. */
export const useInitiativeProjects = (initiativeId: string) =>
  useQuery(orpc.projects.list.queryOptions({ input: { initiativeId, limit: 100 } }));

export const useInitiativeChanges = (onDone?: () => void) => {
  const queryClient = useQueryClient();
  const handlers = useMutationHandlers(keys(), onDone);

  return {
    create: useMutation(orpc.initiatives.create.mutationOptions(handlers)),
    update: useMutation(orpc.initiatives.update.mutationOptions(useMutationHandlers(keys()))),
    // Leaves the page first: refetching the deleted initiative would answer 404.
    remove: useMutation(
      orpc.initiatives.remove.mutationOptions({
        onSuccess: () => {
          onDone?.();
          void queryClient.invalidateQueries({ queryKey: orpc.initiatives.list.key() });
        },
        onError: handlers.onError,
      }),
    ),
    addProjects: useMutation(
      orpc.initiatives.addProjects.mutationOptions(useMutationHandlers(keys())),
    ),
    removeProject: useMutation(
      orpc.initiatives.removeProject.mutationOptions(useMutationHandlers(keys())),
    ),
  };
};
