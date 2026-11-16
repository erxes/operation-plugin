import { useMutation, useQuery } from '@tanstack/react-query';
import type { TRecordContacts, TRecordProperties } from 'erxes-ui';
import { paths } from '../../layout/paths.ts';
import { useLive } from '../../lib/live.ts';
import { PROJECT_LIMITS } from '../../lib/propertyLimits.ts';
import { useMutationHandlers } from '../../lib/mutations.ts';
import type { ProjectChanges } from '../../lib/types.ts';
import { orpc, PLUGIN } from '../../orpc.ts';

/** A project in core's side panel: `useOpenRecord().open({ contentType: PROJECT_TYPE, contentId })`. */
export const PROJECT_TYPE = `${PLUGIN}:project`;

/** The project's timeline in core: the manifest's `timelines` type, for the Activity tab. */
export const PROJECT_TIMELINE = `${PLUGIN}.project`;

/** The project on its own page, where its panel's expand button leads. */
export const projectPath = paths.project;

/** Custom fields on projects: core keeps them and draws the Properties tab; the project the values. */
export const projectProperties: TRecordProperties = {
  type: PROJECT_TIMELINE,
  values: (id) => orpc.projects.properties.queryOptions({ input: { id } }),
  save: (id, patch) => orpc.projects.setProperties.call({ id, patch }),
  limits: PROJECT_LIMITS,
  // Under the project's key, so a change of its teams shows their groups.
  appliesTo: (id) => ({
    queryKey: [...orpc.projects.get.queryKey({ input: { id } }), 'applies-to'],
    queryFn: async ({ signal }) => ({
      team: (await orpc.projects.get.call({ id }, { signal })).teamIds,
    }),
  }),
};

/** The project a panel shows; its slots and tabs share this query, kept live. */
export const useProject = (id: string) => {
  const project = useQuery(orpc.projects.get.queryOptions({ input: { id } }));

  useLive([`project.${id}`], [orpc.projects.get.key({ input: { id } })]);

  return {
    project: project.data,
    error: project.error,
    retry: () => void project.refetch(),
  };
};

/** Saves a change to a project, refreshing the lists it shows in. */
export const useProjectSave = (id: string) => {
  const update = useMutation(
    orpc.projects.update.mutationOptions(useMutationHandlers([orpc.projects.key()])),
  );

  return { update, save: (changes: ProjectChanges) => update.mutate({ id, ...changes }) };
};

/**
 * The project's customer and company, for the relation tabs other plugins add to it. Under the
 * project's own key, so a change to the project refetches them.
 */
export const projectContacts = (id: string) => ({
  queryKey: [...orpc.projects.get.queryKey({ input: { id } }), 'contacts'],
  queryFn: async ({ signal }: { signal: AbortSignal }): Promise<TRecordContacts> => {
    const project = await orpc.projects.get.call({ id }, { signal });

    return {
      customerIds: project.customerId ? [project.customerId] : [],
      companyIds: project.companyId ? [project.companyId] : [],
    };
  },
});
