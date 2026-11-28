import type { TFieldGroupLimit } from 'erxes-ui';
import { orpc } from '~/orpc.ts';

/** What a group is limited to by key; the API's `setProperties` tells core the same keys. */
const choices = <T extends { id: string; name: string }>(
  key: string,
  read: (signal: AbortSignal) => Promise<T[]>,
) => ({
  queryKey: ['operation', 'property-limits', key],
  queryFn: async ({ signal }: { signal: AbortSignal }) =>
    (await read(signal)).map((row) => ({ value: row.id, label: row.name })),
});

const teams: TFieldGroupLimit = {
  key: 'team',
  label: 'Teams',
  options: choices('team', (signal) => orpc.teams.list.call({}, { signal })),
};

const projects: TFieldGroupLimit = {
  key: 'project',
  label: 'Projects',
  options: choices(
    'project',
    async (signal) =>
      (await orpc.projects.list.call({ limit: 100, sort: 'name' }, { signal })).items,
  ),
};

/**
 * What a task's field groups can be limited to, as old sales' groups were to boards and
 * pipelines: a group shows on tasks in one of its picked teams and, when it picks projects,
 * in one of those too.
 */
export const TASK_LIMITS = [teams, projects];

/** A project's groups go by its teams. */
export const PROJECT_LIMITS = [teams];
