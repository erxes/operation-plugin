import {
  type Announcements,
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
import { Button, cn } from 'erxes-ui';
import { useState } from 'react';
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

/** What a screen reader hears while a card moves. */
const useAnnouncements = (name: (id: unknown) => string, column: (id: unknown) => string) => {
  const { t } = useTranslation('operation');

  const announcements: Announcements = {
    onDragStart: ({ active }) => t('drag-start', 'Picked up {{task}}.', { task: name(active.id) }),
    onDragOver: ({ active, over }) =>
      over
        ? t('drag-over', '{{task}} is over {{column}}.', {
            task: name(active.id),
            column: column(over.id),
          })
        : t('drag-outside', '{{task}} is outside the columns.', { task: name(active.id) }),
    onDragEnd: ({ active, over }) =>
      over
        ? t('drag-end', '{{task}} moved to {{column}}.', {
            task: name(active.id),
            column: column(over.id),
          })
        : t('drag-dropped', '{{task}} was dropped back.', { task: name(active.id) }),
    onDragCancel: ({ active }) =>
      t('drag-cancel', 'Moving {{task}} was cancelled.', { task: name(active.id) }),
  };

  return {
    announcements,
    screenReaderInstructions: {
      draggable: t(
        'drag-instructions',
        'To move a task, press Space, pick a column with the left and right arrows, and press Space again. Escape cancels.',
      ),
    },
  };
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

  const accessibility = useAnnouncements(
    (id) => {
      const task = taskOf(id);

      return task ? taskRef(lookups.teams.get(task.teamId)?.name, task.number) : '';
    },
    (id) => groupOf(id)?.name ?? '',
  );

  const drop = ({ active, over }: DragEndEvent) => {
    setDragging(null);

    const task = taskOf(active.id);
    const group = groupOf(over?.id);

    if (task && group && !group.tasks.some((each) => each.id === task.id)) onMove(task, group);
  };

  const active = taskOf(dragging);

  return (
    <DndContext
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
