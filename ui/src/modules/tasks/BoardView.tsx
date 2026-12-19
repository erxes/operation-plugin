import { useQueryClient } from '@tanstack/react-query';
import { Board, type BoardMove } from 'erxes-ui';
import { memo, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMembers } from '~/lib/members.ts';
import type { Task, TaskFilter } from '~/lib/types.ts';
import { BoardCard } from './BoardCard.tsx';
import { defaultsOf, type GroupDefaults, type TaskGroup } from './taskGroups.tsx';
import { useRowLookups } from './useRowLookups.ts';
import { useTaskReorder } from './useTaskOrder.ts';
import { inGroup, loadedTasks, useGroupTasks } from './useTasks.ts';

type Props = {
  groups: TaskGroup[];
  /** What the page and its bar fix; each column narrows it to its group. */
  filter: TaskFilter;
  teamId: string | undefined;
  canUpdate: boolean;
  onCreate?: (defaults: GroupDefaults) => void;
  /** A card dropped in another column: it takes the column's value. */
  onRegroup: (task: Task, group: TaskGroup) => Promise<void>;
};

const PAGE = 30;

/** Each column's loaded cards in order, for finding a dropped card's neighbours. */
type Shown = Map<string, Task[]>;

/** A column: its own tasks, a page at a time as it scrolls, and how many match in all. */
const Column = memo(function Column({
  group,
  filter,
  teamId,
  onCreate,
  shown,
}: Pick<Props, 'filter' | 'teamId' | 'onCreate'> & { group: TaskGroup; shown: Shown }) {
  const { t } = useTranslation('operation');
  const query = useGroupTasks(filter, group.filter, { limit: PAGE, enabled: true });
  const defaults = defaultsOf(group.filter);

  // A task whose group just changed leaves its column before the lists refetch.
  const tasks = (query.data?.pages.flatMap((page) => page.items) ?? []).filter((task) =>
    inGroup(task, group.filter),
  );

  useEffect(() => {
    shown.set(group.key, tasks);
  });

  const lookups = useRowLookups(tasks, teamId);
  const members = useMembers(tasks.map((task) => task.assigneeId));

  return (
    <Board.Column
      id={group.key}
      title={group.name}
      color={group.color}
      count={group.total}
      add={
        onCreate && defaults
          ? {
              label: t('new-task-in', 'New task in {{name}}', { name: group.name }),
              onClick: () => onCreate(defaults),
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

/** The card above `beforeId` in a column, or its last card; never the moved one. */
const aboveOf = (cards: Task[], id: string, beforeId: string | null) => {
  const others = cards.filter((card) => card.id !== id);
  const index = beforeId ? others.findIndex((card) => card.id === beforeId) : others.length;

  return others[(index === -1 ? others.length : index) - 1]?.id ?? null;
};

/**
 * erxes-ui's board, a column per group: each loads its own tasks as it scrolls. A card dropped
 * in another column takes its value; in manual order it also keeps the place it lands in.
 */
export const BoardView = ({ groups, filter, teamId, canUpdate, onCreate, onRegroup }: Props) => {
  const queryClient = useQueryClient();
  const reorder = useTaskReorder();
  const [shown] = useState<Shown>(() => new Map());
  const manual = filter.sort === 'manual';

  const move = async ({ id, columnId, fromColumnId, beforeId }: BoardMove) => {
    // Each column loads its own tasks: the card's task is found among every loaded list.
    const task = loadedTasks(queryClient).get(id);
    const group = groups.find((each) => each.key === columnId);

    if (!canUpdate || !task || !group) return;

    if (manual) {
      const afterId = aboveOf(shown.get(columnId) ?? [], id, beforeId);

      await reorder(task, group.filter, { afterId, beforeId });
    }

    if (columnId !== fromColumnId) await onRegroup(task, group);
  };

  return (
    <Board ordered={manual && canUpdate} onMove={(drop) => void move(drop)}>
      {groups.map((group) => (
        <Column
          key={group.key}
          group={group}
          filter={filter}
          teamId={teamId}
          onCreate={onCreate}
          shown={shown}
        />
      ))}
    </Board>
  );
};
