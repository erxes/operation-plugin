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
import { Button, cn, useSortAccessibility } from 'erxes-ui';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StatusIcon } from '~/components/icons.tsx';
import { taskRef } from '~/lib/format.ts';
import { useMembers } from '~/lib/members.ts';
import { STATUS_TYPES, type Status, type Task } from '~/lib/types.ts';
import { BoardCard, CardBody, type CardProps } from './BoardCard.tsx';
import type { RowLookups, TaskGroup } from './useRowLookups.ts';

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

/** A column: its tasks loaded so far, and how many match in all. */
type BoardColumn = TaskGroup & { total: number };

type Props = {
  groups: BoardColumn[];
  lookups: RowLookups;
  canUpdate: boolean;
  onCreate?: (status: Status) => void;
  onMove: (task: Task, group: TaskGroup) => void;
};

const Column = ({
  group,
  cards,
  canUpdate,
  onCreate,
}: {
  group: BoardColumn;
  cards: CardProps[];
  canUpdate: boolean;
  onCreate?: (status: Status) => void;
}) => {
  const { t } = useTranslation('operation');
  const { setNodeRef, isOver } = useDroppable({ id: group.key });
  // An empty cancelled column folds to its header; it still takes drops.
  const folded = group.type === STATUS_TYPES.cancelled && group.total === 0 && cards.length === 0;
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
          {cards.map((card) => (
            <BoardCard key={card.task.id} {...card} disabled={!canUpdate} />
          ))}
        </ul>
      )}
    </section>
  );
};

/** Columns per status; dropping a card in one changes the task's status. */
export const BoardView = ({ groups, lookups, canUpdate, onCreate, onMove }: Props) => {
  const tasks = groups.flatMap((group) => group.tasks);
  const members = useMembers(tasks.map((task) => task.assigneeId));
  const [dragging, setDragging] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: byColumn }),
  );

  const cardOf = (task: Task): CardProps => ({
    task,
    team: lookups.teams.get(task.teamId),
    tags: task.tagIds.flatMap((id) => lookups.tagsById.get(id) ?? []),
    assignee: task.assigneeId ? members.get(task.assigneeId) : undefined,
  });

  const taskOf = (id: unknown) => tasks.find((task) => task.id === id);
  const groupOf = (id: unknown) => groups.find((group) => group.key === id);

  // dnd-kit numbers its screen-reader text from 0 in each copy of it, so web's own lists would
  // share the id and a card would read web's instructions.
  const dndId = useId();

  // A card reads as its task's reference, a column as its status.
  const accessibility = useSortAccessibility((id) => {
    const task = taskOf(id);

    return task
      ? taskRef(lookups.teams.get(task.teamId)?.name, task.number)
      : (groupOf(id)?.name ?? '');
  });

  const drop = ({ active, over }: DragEndEvent) => {
    setDragging(null);

    const task = taskOf(active.id);
    const group = groupOf(over?.id);

    if (task && group && !group.tasks.some((each) => each.id === task.id)) onMove(task, group);
  };

  const active = taskOf(dragging);

  return (
    <DndContext
      id={dndId}
      sensors={sensors}
      accessibility={accessibility}
      onDragStart={({ active: start }) => setDragging(String(start.id))}
      onDragCancel={() => setDragging(null)}
      onDragEnd={drop}
    >
      <div className="flex min-h-0 flex-1 gap-3 overflow-x-auto hide-scroll p-3">
        {groups.map((group) => (
          <Column
            key={group.key}
            group={group}
            cards={group.tasks.map(cardOf)}
            canUpdate={canUpdate}
            onCreate={onCreate}
          />
        ))}
      </div>
      <DragOverlay>
        {active && (
          <div className="flex w-72 flex-col gap-2 rounded-lg border bg-background p-3 shadow-lg">
            <CardBody {...cardOf(active)} />
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
};
