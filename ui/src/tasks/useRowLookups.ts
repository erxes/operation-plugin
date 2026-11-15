import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  type Status,
  STATUS_TYPE_COLORS,
  STATUS_TYPE_LABELS,
  STATUS_TYPE_ORDER,
  type Task,
} from '../lib/types.ts';
import { orpc } from '../orpc.ts';
import { useTeamStatuses, useTeamsById } from './useTasks.ts';

/** A run of tasks sharing a status (one team) or a status type (several): a board column. */
export type TaskGroup = {
  key: string;
  name: string;
  type: number;
  color: string;
  /** The status a "+" in the header starts a new task in. */
  status?: Status;
  tasks: Task[];
};

/** Teams, tags and statuses the rows and cards show. */
export const useRowLookups = (tasks: Task[], teamId: string | undefined) => {
  const teams = useTeamsById();
  const tags = useQuery(orpc.tags.list.queryOptions({ input: {} }));
  const tagsById = new Map((tags.data ?? []).map((tag) => [tag.id, tag]));

  const statuses = useTeamStatuses([
    ...(teamId ? [teamId] : []),
    ...tasks.map((task) => task.teamId),
  ]);

  return { teams, tagsById, statuses };
};

export type RowLookups = ReturnType<typeof useRowLookups>;

/**
 * The groups a list or board shows. With one team, each of its statuses
 * (`all` keeps the empty ones, for board columns); across teams, each status type.
 */
export const useGroups = (tasks: Task[], statuses: Status[] | undefined, all: boolean) => {
  const { t } = useTranslation('operation');

  if (statuses) {
    return statuses
      .map((status) => ({
        key: `status:${status.id}`,
        name: status.name,
        type: status.type,
        color: status.color,
        status,
        tasks: tasks.filter((task) => task.statusId === status.id),
      }))
      .filter((group) => all || group.tasks.length > 0);
  }

  return STATUS_TYPE_ORDER.map((type): TaskGroup => {
    const [key, english] = STATUS_TYPE_LABELS[type] ?? ['', ''];

    return {
      key: `type:${type}`,
      name: t(key, english),
      type,
      color: STATUS_TYPE_COLORS[type] ?? '',
      tasks: tasks.filter((task) => task.statusType === type),
    };
  }).filter((group) => all || group.tasks.length > 0);
};
