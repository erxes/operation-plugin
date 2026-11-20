import {
  DndContext,
  type DragEndEvent,
  DragOverlay,
  type KeyboardCoordinateGetter,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { IconPlus } from '@tabler/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import { Button, cn, Skeleton, useSortAccessibility } from 'erxes-ui';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StatusIcon } from '~/components/icons.tsx';
import { taskRef } from '~/lib/format.ts';
import { useMembers } from '~/lib/members.ts';
import { STATUS_TYPES, type Status, type Task, type TaskFilter } from '~/lib/types.ts';
import { useLoadMore } from '~/lib/useLoadMore.ts';
import { BoardCard, CardBody, type CardProps } from './BoardCard.tsx';
import { type TaskGroup, useRowLookups } from './useRowLookups.ts';
import { inGroup, loadedTasks, useGroupTasks, useTeamsById } from './useTasks.ts';

/** Left and right arrows move a card a whole column, not a few pixels. */
const byColumn: KeyboardCoordinateGetter = (event, { context }) => {
  const step = { ArrowRight: 1, ArrowLeft: -1 }[event.code];
  const card = context.collisionRect;

  if (!step || !card) return undefined;

  const columns = [...context.droppableRects.values()].toSorted((a, b) => a.left - b.left);
  const center = card.left + card.width / 2;
  const here = columns.findIndex((rect) => center >= rect.left && center <= rect.right);
  const target = columns[here + step];

  return target
    ? { x: target.left + (target.width - card.width) / 2, y: target.top + 48 }
    : undefined;
};

type Props = {
  groups: TaskGroup[];
  /** What the page and its bar fix; each column narrows it to its status. */
  filter: TaskFilter;
  teamId: string | undefined;
  canUpdate: boolean;
  onCreate?: (status: Status) => void;
  onMove: (task: Task, group: TaskGroup) => void;
};

/** A task as a card: its team, tags and assignee. */
const useCards = (tasks: Task[], teamId: string | undefined) => {
  const lookups = useRowLookups(tasks, teamId);
  const members = useMembers(tasks.map((task) => task.assigneeId));

  return (task: Task): CardProps => ({
    task,
    team: lookups.teams.get(task.teamId),
    tags: task.tagIds.flatMap((id) => lookups.tagsById.get(id) ?? []),
    assignee: task.assigneeId ? members.get(task.assigneeId) : undefined,
  });
};

const PAGE = 30;

/** A column: its own tasks, a page at a time as it scrolls, and how many match in all. */
const Column = ({
  group,
  filter,
  teamId,
  canUpdate,
  onCreate,
}: Omit<Props, 'groups' | 'onMove'> & { group: TaskGroup }) => {
  const { t } = useTranslation('operation');
  const { setNodeRef, isOver } = useDroppable({ id: group.key });
  // An empty cancelled column folds to its header; it still takes drops.
  const folded = group.type === STATUS_TYPES.cancelled && group.total === 0;
  const query = useGroupTasks(filter, group.filter, { limit: PAGE, enabled: !folded });

  const tasks = (query.data?.pages.flatMap((page) => page.items) ?? []).filter((task) =>
    inGroup(task, group.filter),
  );

  const cardOf = useCards(tasks, teamId);
  const sentinel = useLoadMore<HTMLLIElement>(query);
  const { status } = group;

  return (
    <section
      ref={setNodeRef}
      aria-label={group.name}
      className={cn(
        'flex min-h-0 shrink-0 flex-col rounded-lg bg-muted',
        folded ? 'w-48' : 'w-72',
        isOver && 'ring-1 ring-primary',
      )}
    >
      <h2 className="flex h-10 items-center gap-2 px-3 text-xs font-medium">
        <StatusIcon type={group.type} color={group.color} />
        <span className="truncate">{group.name}</span>
        <span className="text-muted-foreground tabular-nums">{group.total}</span>
        {onCreate && status && !folded && (
          <Button
            variant="ghost"
            size="icon"
            className="ml-auto"
            aria-label={t('new-task-in', 'New task in {{name}}', { name: group.name })}
            onClick={() => onCreate(status)}
          >
            <IconPlus />
          </Button>
        )}
      </h2>
      {!folded && (
        <ul className="flex min-h-24 flex-1 flex-col gap-2 overflow-y-auto hide-scroll p-2 pt-0">
          {query.isPending &&
            [0, 1, 2].map((key) => (
              <li key={key} aria-hidden>
                <Skeleton radius="lg" className="h-20" />
              </li>
            ))}
          {tasks.map((task) => (
            <BoardCard key={task.id} {...cardOf(task)} disabled={!canUpdate} />
          ))}
          <li ref={sentinel} className="h-px shrink-0" aria-hidden />
          {query.isFetchingNextPage && (
            <li aria-hidden>
              <Skeleton radius="lg" className="h-20" />
            </li>
          )}
        </ul>
      )}
    </section>
  );
};

/** The dragged card's copy under the pointer. */
const DraggedCard = ({ task, teamId }: { task: Task; teamId: string | undefined }) => (
  <div className="flex w-72 flex-col gap-2 rounded-lg border bg-background p-3 shadow-lg">
    <CardBody {...useCards([task], teamId)(task)} />
  </div>
);

/** Columns per status; dropping a card in one changes the task's status. */
export const BoardView = ({ groups, filter, teamId, canUpdate, onCreate, onMove }: Props) => {
  const queryClient = useQueryClient();
  const teams = useTeamsById();
  const [dragging, setDragging] = useState<Task | null>(null);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: byColumn }),
  );

  // Each column loads its own tasks: a card is found among every loaded list.
  const taskOf = (id: unknown) =>
    typeof id === 'string' ? loadedTasks(queryClient).get(id) : undefined;

  const groupOf = (id: unknown) => groups.find((group) => group.key === id);

  // dnd-kit numbers its screen-reader text from 0 in each copy of it, so web's own lists would
  // share the id and a card would read web's instructions.
  const dndId = useId();

  // A card reads as its task's reference, a column as its status.
  const accessibility = useSortAccessibility((id) => {
    const task = taskOf(id);

    return task ? taskRef(teams.get(task.teamId)?.key, task.number) : (groupOf(id)?.name ?? '');
  });

  const drop = ({ active, over }: DragEndEvent) => {
    setDragging(null);

    const task = taskOf(active.id);
    const group = groupOf(over?.id);

    if (task && group && !inGroup(task, group.filter)) onMove(task, group);
  };

  return (
    <DndContext
      id={dndId}
      sensors={sensors}
      accessibility={accessibility}
      onDragStart={({ active: start }) => setDragging(taskOf(start.id) ?? null)}
      onDragCancel={() => setDragging(null)}
      onDragEnd={drop}
    >
      <div className="flex min-h-0 flex-1 gap-3 overflow-x-auto hide-scroll p-3">
        {groups.map((group) => (
          <Column
            key={group.key}
            group={group}
            filter={filter}
            teamId={teamId}
            canUpdate={canUpdate}
            onCreate={onCreate}
          />
        ))}
      </div>
      <DragOverlay>{dragging && <DraggedCard task={dragging} teamId={teamId} />}</DragOverlay>
    </DndContext>
  );
};
