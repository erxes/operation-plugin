import { useQueryClient } from '@tanstack/react-query';
import { Board, type BoardMove } from 'erxes-ui';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { useMembers } from '~/lib/members.ts';
import type { Status, Task, TaskFilter } from '~/lib/types.ts';
import { BoardCard } from './BoardCard.tsx';
import { type TaskGroup, useRowLookups } from './useRowLookups.ts';
import { inGroup, loadedTasks, useGroupTasks } from './useTasks.ts';

type Props = {
  groups: TaskGroup[];
  /** What the page and its bar fix; each column narrows it to its status. */
  filter: TaskFilter;
  teamId: string | undefined;
  canUpdate: boolean;
  onCreate?: (status: Status) => void;
  onMove: (task: Task, group: TaskGroup) => void;
};

const PAGE = 30;

/** A column: its own tasks, a page at a time as it scrolls, and how many match in all. */
const Column = memo(function Column({
  group,
  filter,
  teamId,
  onCreate,
}: Pick<Props, 'filter' | 'teamId' | 'onCreate'> & { group: TaskGroup }) {
  const { t } = useTranslation('operation');
  const query = useGroupTasks(filter, group.filter, { limit: PAGE, enabled: true });

  // A task whose status just changed leaves its column before the lists refetch.
  const tasks = (query.data?.pages.flatMap((page) => page.items) ?? []).filter((task) =>
    inGroup(task, group.filter),
  );

  const lookups = useRowLookups(tasks, teamId);
  const members = useMembers(tasks.map((task) => task.assigneeId));
  const { status } = group;

  return (
    <Board.Column
      id={group.key}
      title={group.name}
      color={group.color}
      count={group.total}
      add={
        onCreate && status
          ? {
              label: t('new-task-in', 'New task in {{name}}', { name: group.name }),
              onClick: () => onCreate(status),
            }
          : undefined
      }
      loading={query.isPending}
      error={query.error?.message}
      empty={t('no-tasks-here', 'No tasks here')}
      pages={query}
    >
      {tasks.map((task) => (
        <BoardCard
          key={task.id}
          task={task}
          team={lookups.teams.get(task.teamId)}
          tags={task.tagIds.flatMap((id) => lookups.tagsById.get(id) ?? [])}
          assignee={task.assigneeId ? members.get(task.assigneeId) : undefined}
          summary={lookups.summaries.get(task.id)}
        />
      ))}
    </Board.Column>
  );
});

/**
 * erxes-ui's board, a column per status: each loads its own tasks as it scrolls, and a card
 * dropped in another column takes its status.
 */
export const BoardView = ({ groups, filter, teamId, canUpdate, onCreate, onMove }: Props) => {
  const queryClient = useQueryClient();

  const move = ({ id, columnId, fromColumnId }: BoardMove) => {
    // Each column loads its own tasks: the card's task is found among every loaded list.
    const task = loadedTasks(queryClient).get(id);
    const group = groups.find((each) => each.key === columnId);

    if (canUpdate && task && group && columnId !== fromColumnId) onMove(task, group);
  };

  return (
    <Board onMove={move}>
      {groups.map((group) => (
        <Column key={group.key} group={group} filter={filter} teamId={teamId} onCreate={onCreate} />
      ))}
    </Board>
  );
};
