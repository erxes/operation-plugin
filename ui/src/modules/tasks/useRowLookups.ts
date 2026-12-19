import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  type Status,
  STATUS_TYPE_COLORS,
  STATUS_TYPE_LABELS,
  STATUS_TYPE_ORDER,
  type Task,
} from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import {
  countIn,
  type GroupFilter,
  type TaskCounts,
  useTeamStatuses,
  useTeamsById,
} from './useTasks.ts';
import { useTaskSummaries } from './TaskMarks.tsx';

/** A status (one team) or a status type (several): a board column or a list group. */
export type TaskGroup = {
  key: string;
  name: string;
  type: number;
  color: string;
  /** The status a "+" in the header starts a new task in. */
  status?: Status;
  /** Which tasks the group loads. */
  filter: GroupFilter;
  /** How many tasks match in the group, loaded or not. */
  total: number;
};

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

/**
 * The groups a list or board shows. With one team, each of its statuses; across teams, each
 * status type. `all` keeps the empty ones, for board columns.
 */
export const useGroups = (
  statuses: Status[] | undefined,
  counts: TaskCounts,
  all: boolean,
): TaskGroup[] => {
  const { t } = useTranslation('operation');

  const groups = statuses
    ? statuses.map((status) => ({
        key: `status:${status.id}`,
        name: status.name,
        type: status.type,
        color: status.color,
        status,
        filter: { statusId: status.id },
      }))
    : STATUS_TYPE_ORDER.map((type) => {
        const [key, english] = STATUS_TYPE_LABELS[type] ?? ['', ''];

        return {
          key: `type:${type}`,
          name: t(key, english),
          type,
          color: STATUS_TYPE_COLORS[type] ?? '',
          filter: { statusType: type },
        };
      });

  return groups
    .map((group) => ({ ...group, total: countIn(counts, group.filter) }))
    .filter((group) => all || group.total > 0);
};
