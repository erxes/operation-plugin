import { IconChecklist } from '@tabler/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '~/components/States.tsx';
import { useMe } from '~/lib/me.ts';
import type { Status, Task, TaskFilter } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { BoardView } from './BoardView.tsx';
import { type TaskGroup, useGroups } from './useRowLookups.ts';
import { useTaskUpdate } from './useTaskChanges.ts';
import { type TaskCounts, useTeamStatuses } from './useTasks.ts';

/**
 * A card dropped in a column gets the column's status, or its team's first of
 * the column's type; shown before the API answers.
 */
const useMove = () => {
  const { t } = useTranslation('operation');
  const queryClient = useQueryClient();
  const update = useTaskUpdate();

  return async (task: Task, group: TaskGroup) => {
    const statuses = await queryClient.query({
      ...orpc.statuses.list.queryOptions({ input: { teamId: task.teamId } }),
      staleTime: 'static',
    });

    const status = group.status ?? statuses.find((each) => each.type === group.type);

    if (status) await update.change(task, { statusId: status.id }, { statusType: status.type });
    else {
      toast({
        variant: 'destructive',
        title: t('no-status-of-type', "The task's team has no status of this type"),
      });
    }
  };
};

/** Columns per status (one team) or status type (several); each loads its cards as it scrolls. */
export const TasksBoard = ({
  counts,
  filter,
  teamId,
  empty,
  onCreate,
}: {
  counts: TaskCounts;
  filter: TaskFilter;
  teamId: string | undefined;
  empty: ReactNode;
  onCreate?: (status: Status) => void;
}) => {
  const me = useMe();
  const statuses = useTeamStatuses(teamId ? [teamId] : []);
  const groups = useGroups(teamId ? statuses.get(teamId) : undefined, counts, true);
  const move = useMove();

  if (counts && !counts.totalCount) return <>{empty}</>;

  return (
    <BoardView
      groups={groups}
      filter={filter}
      teamId={teamId}
      canUpdate={me.can('task.update')}
      onCreate={onCreate}
      onMove={(task, group) => void move(task, group)}
    />
  );
};

/** No tasks: none match the bar's filter, or there are none yet (create one). */
export const NoTasks = ({ action, filtered }: { action?: ReactNode; filtered: boolean }) => {
  const { t } = useTranslation('operation');

  return filtered ? (
    <EmptyState
      icon={<IconChecklist />}
      title={t('no-matching-tasks', 'No tasks match these filters')}
      description={t('no-matching-tasks-hint', 'Change or clear a filter in the bar above.')}
    />
  ) : (
    <EmptyState
      icon={<IconChecklist />}
      title={t('no-tasks', 'No tasks yet')}
      description={t('no-tasks-hint', 'Tasks you create or are given show up here.')}
      action={action}
    />
  );
};
