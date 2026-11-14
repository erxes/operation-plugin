import { ColorMark } from '../components/ColorMark.tsx';
import { IconCalendar } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Badge, cn } from 'erxes-ui';
import { Link } from 'react-router-dom';
import { PriorityIcon } from '../components/icons.tsx';
import { MemberAvatar } from '../components/MemberAvatar.tsx';
import { StatusPicker } from '../components/pickers.tsx';
import { paths } from '../layout/paths.ts';
import { useMe } from '../lib/me.ts';
import { shortDate, taskRef } from '../lib/format.ts';
import type { Member } from '../lib/members.ts';
import { useMutationHandlers } from '../lib/mutations.ts';
import type { Tag, Task, Team } from '../lib/types.ts';
import { orpc } from '../orpc.ts';

const overdue = (task: Task) =>
  task.targetDate !== null && task.statusType !== 4 && task.statusType !== 5
    ? new Date(task.targetDate) < new Date()
    : false;

/** One line of a task list; the status changes in place, the rest opens the task. */
export const TaskRow = ({
  task,
  team,
  assignee,
  tags,
  projectName,
}: {
  task: Task;
  team: Team | undefined;
  assignee: Member | undefined;
  tags: Tag[];
  projectName?: string;
}) => {
  const me = useMe();

  const update = useMutation(
    orpc.tasks.update.mutationOptions(useMutationHandlers([orpc.tasks.key()])),
  );

  return (
    <li className="group flex h-10 items-center gap-2 border-b px-3 text-sm hover:bg-accent/50">
      <PriorityIcon priority={task.priority} />
      <span className="w-16 shrink-0 text-xs text-muted-foreground tabular-nums">
        {taskRef(team?.name, task.number)}
      </span>
      <StatusPicker
        teamId={task.teamId}
        value={task.statusId}
        onChange={(statusId) => update.mutate({ id: task.id, statusId })}
        variant="ghost"
        className="w-8 shrink-0"
        disabled={!me.can('task.update')}
        iconOnly
      />
      <Link
        to={paths.task(task.id)}
        className="min-w-0 flex-1 truncate font-medium hover:underline"
      >
        {task.name}
      </Link>
      <span className="hidden items-center gap-1.5 md:flex">
        {tags.slice(0, 2).map((tag) => (
          <Badge key={tag.id} variant="secondary">
            <span className="flex items-center gap-1.5">
              <ColorMark className="size-2 rounded-full" color={tag.color} />
              {tag.name}
            </span>
          </Badge>
        ))}
        {projectName && (
          <Badge variant="ghost" className="max-w-40">
            <span className="truncate">{projectName}</span>
          </Badge>
        )}
      </span>
      {task.targetDate && (
        <span
          className={cn(
            'hidden shrink-0 items-center gap-1 text-xs sm:flex',
            overdue(task) ? 'text-destructive' : 'text-muted-foreground',
          )}
        >
          <IconCalendar className="size-3.5" aria-hidden />
          {shortDate(task.targetDate)}
        </span>
      )}
      <MemberAvatar member={assignee} />
    </li>
  );
};
