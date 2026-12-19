import { IconCalendar } from '@tabler/icons-react';
import { Badge, Board, cn, useFormat } from 'erxes-ui';
import { ColorMark } from '~/components/ColorMark.tsx';
import { PriorityIcon } from '~/components/icons.tsx';
import { MemberAvatar } from '~/components/MemberAvatar.tsx';
import { taskRef } from '~/lib/format.ts';
import type { Member } from '~/lib/members.ts';
import type { Tag, Task, Team } from '~/lib/types.ts';
import { overdue } from './TaskCells.tsx';
import { TaskMarks, type TaskSummary } from './TaskMarks.tsx';
import { useOpenTask } from './useOpenTask.ts';

export type CardProps = {
  task: Task;
  team: Team | undefined;
  tags: Tag[];
  assignee: Member | undefined;
  summary: TaskSummary | undefined;
};

/**
 * A task on the board: its priority, reference and assignee, its name, tags and due date. Click
 * it to open it beside the board; drag it (or Space, arrows, Space) to another column.
 */
export const BoardCard = ({ task, team, tags, assignee, summary }: CardProps) => {
  const format = useFormat();
  const openTask = useOpenTask();

  return (
    <Board.Card id={task.id} title={task.name} onOpen={() => openTask(task.id)}>
      <span className="flex items-center gap-2 text-xs text-muted-foreground">
        <PriorityIcon priority={task.priority} />
        <span className="tabular-nums">{taskRef(team?.key, task.number)}</span>
        <MemberAvatar member={assignee} pending={Boolean(task.assigneeId)} className="ml-auto" />
      </span>
      <span className="line-clamp-2 text-sm font-medium">{task.name}</span>
      <TaskMarks summary={summary} />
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
    </Board.Card>
  );
};
