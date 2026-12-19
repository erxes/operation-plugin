import { IconChecklist } from '@tabler/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '~/components/States.tsx';
import { useMe } from '~/lib/me.ts';
import type { Task, TaskFilter } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { BoardView } from './BoardView.tsx';
import { type GroupDefaults, type TaskGroup, useTaskGroups } from './taskGroups.tsx';
import { type RowChanges, useTaskUpdate } from './useTaskChanges.ts';
import type { GroupBy, TaskCounts } from './useTasks.ts';

/** What a card dropped in a group's column changes: the column's status, assignee and so on. */
const changeOf = (group: TaskGroup): RowChanges | undefined => {
  const { groupBy, groupValue } = group.filter;

  if (groupBy === 'status' && group.status) return { statusId: group.status.id };

  if (groupBy === 'assignee') return { assigneeId: groupValue };

  if (groupBy === 'priority') return { priority: Number(groupValue) };

  if (groupBy === 'project') return { projectId: groupValue };

  return groupBy === 'cycle' ? { cycleId: groupValue } : undefined;
};

/**
 * A card dropped in a column gets the column's value. A status type's column gives the task its
 * team's first status of that type. The lists show it before the API answers.
 */
const useRegroup = () => {
  const { t } = useTranslation('operation');
  const queryClient = useQueryClient();
  const update = useTaskUpdate();

  return async (task: Task, group: TaskGroup) => {
    const change = changeOf(group);

    if (change) {
      await update.change(task, change, group.status ? { statusType: group.status.type } : {});

      return;
    }

    const statuses = await queryClient.query({
      ...orpc.statuses.list.queryOptions({ input: { teamId: task.teamId } }),
      staleTime: 'static',
    });

    const status = statuses.find((each) => String(each.type) === group.filter.groupValue);

    if (status) await update.change(task, { statusId: status.id }, { statusType: status.type });
    else {
      toast({
        variant: 'destructive',
        title: t('no-status-of-type', "The task's team has no status of this type"),
      });
    }
  };
};

/** Statuses and priorities keep their empty columns; assignees, projects and cycles show theirs. */
const FIXED: GroupBy[] = ['status', 'statusType', 'priority'];

/**
 * A column per group (a status by default), each loading its cards as it scrolls. In manual
 * order a card dragged within or across columns keeps the place it is dropped in.
 */
export const TasksBoard = ({
  counts,
  filter,
  teamId,
  by,
  empty,
  onCreate,
}: {
  counts: TaskCounts;
  filter: TaskFilter;
  teamId: string | undefined;
  by: GroupBy;
  empty: ReactNode;
  onCreate?: (defaults: GroupDefaults) => void;
}) => {
  const me = useMe();
  const groups = useTaskGroups(by, counts, { teamId, all: FIXED.includes(by) });
  const regroup = useRegroup();

  if (counts && !counts.totalCount) return <>{empty}</>;

  return (
    <BoardView
      groups={groups}
      filter={filter}
      teamId={teamId}
      canUpdate={me.can('task.update')}
      onCreate={onCreate}
      onRegroup={regroup}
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
