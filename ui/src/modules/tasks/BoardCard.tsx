import { useDraggable } from '@dnd-kit/core';
import { IconCalendar } from '@tabler/icons-react';
import { Badge, cn, useFormat } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ColorMark } from '~/components/ColorMark.tsx';
import { PriorityIcon } from '~/components/icons.tsx';
import { MemberAvatar } from '~/components/MemberAvatar.tsx';
import { paths } from '~/layout/paths.ts';
import { taskRef } from '~/lib/format.ts';
import type { Member } from '~/lib/members.ts';
import type { Tag, Task, Team } from '~/lib/types.ts';
import { overdue } from './TaskCells.tsx';
import { plainClick, useOpenTask } from './useOpenTask.ts';

export type CardProps = {
  task: Task;
  team: Team | undefined;
  tags: Tag[];
  assignee: Member | undefined;
};

/** What a card shows; the dragged copy uses it too. */
export const CardBody = ({ task, team, tags, assignee }: CardProps) => {
  const format = useFormat();
  const openTask = useOpenTask();

  return (
    <>
      <span className="flex items-center gap-2 text-xs text-muted-foreground">
        <PriorityIcon priority={task.priority} />
        <span className="tabular-nums">{taskRef(team?.name, task.number)}</span>
        <MemberAvatar member={assignee} pending={Boolean(task.assigneeId)} className="ml-auto" />
      </span>
      <Link
        to={paths.task(task.id)}
        className="line-clamp-2 text-sm font-medium hover:underline"
        // A click opens the task beside the board; a drag starting on the title still moves the card.
        draggable={false}
        onClick={(event) => {
          if (!plainClick(event)) return;
          event.preventDefault();
          openTask(task.id);
        }}
      >
        {task.name}
      </Link>
      {(tags.length > 0 || task.targetDate) && (
        <span className="flex flex-wrap items-center gap-1.5">
          {tags.slice(0, 3).map((tag) => (
            <Badge key={tag.id} variant="secondary">
              <span className="flex items-center gap-1.5">
                <ColorMark className="size-2 rounded-full" color={tag.color} />
                {tag.name}
              </span>
            </Badge>
          ))}
          {task.targetDate && (
            <span
              className={cn(
                'flex items-center gap-1 text-xs',
                overdue(task) ? 'text-destructive' : 'text-muted-foreground',
              )}
            >
              <IconCalendar className="size-3.5" aria-hidden />
              {format.date(task.targetDate, 'MMM d')}
            </span>
          )}
        </span>
      )}
    </>
  );
};

/** A task on the board: drag it (or Space, arrows, Space) to another column. */
export const BoardCard = ({ disabled, ...props }: CardProps & { disabled: boolean }) => {
  const { t } = useTranslation('operation');

  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: props.task.id,
    disabled,
    attributes: { roleDescription: t('movable-card', 'movable card') },
  });

  return (
    <li
      ref={setNodeRef}
      data-task-card={props.task.id}
      className={cn(
        'flex flex-col gap-2 rounded-lg border bg-background p-3 shadow-xs outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring/70',
        isDragging && 'opacity-50',
      )}
      {...attributes}
      {...listeners}
    >
      <CardBody {...props} />
    </li>
  );
};
