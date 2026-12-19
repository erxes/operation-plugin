import { IconCalendar } from '@tabler/icons-react';
import { Badge, cn, DateField } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ColorMark } from '~/components/ColorMark.tsx';
import { MemberPicker } from '~/components/MemberPicker.tsx';
import { PriorityPicker, ProjectPicker, StatusPicker } from '~/components/pickers.tsx';
import { paths } from '~/layout/paths.ts';
import { fromIsoDay, isoDayOf, taskRef } from '~/lib/format.ts';
import type { Status, Tag, Task, Team } from '~/lib/types.ts';
import { overdue } from './TaskCells.tsx';
import { TaskMarks, type TaskSummary } from './TaskMarks.tsx';
import { type RowChanges, useTaskUpdate } from './useTaskChanges.ts';
import { plainClick, useOpenTask } from './useOpenTask.ts';

/** The first two tags, and how many more. */
const RowTags = ({ tags }: { tags: Tag[] }) => (
  <span className="flex items-center gap-1.5">
    {tags.slice(0, 2).map((tag) => (
      <Badge key={tag.id} variant="secondary">
        <span className="flex items-center gap-1.5">
          <ColorMark className="size-2 rounded-full" color={tag.color} />
          {tag.name}
        </span>
      </Badge>
    ))}
    {tags.length > 2 && <span className="text-xs text-muted-foreground">+{tags.length - 2}</span>}
  </span>
);

/** An empty cell shows its control only on hover or focus, so a row stays quiet. */
const Reveal = ({
  empty,
  width,
  children,
}: {
  empty: boolean;
  /** A fixed column, so the cells line up from row to row. */
  width: 'w-40' | 'w-32';
  children: ReactNode;
}) => (
  <span
    className={cn(
      'flex shrink-0 items-center justify-end',
      width,
      empty && 'opacity-0 group-hover/list-row:opacity-100 group-focus-within/list-row:opacity-100',
    )}
  >
    {children}
  </span>
);

/** On a wide screen: the project (unless the list is a project's) and the due date. */
const ProjectAndDue = ({
  task,
  showProject,
  disabled,
  change,
}: {
  task: Task;
  showProject: boolean;
  disabled: boolean;
  change: (changes: RowChanges) => void;
}) => {
  const { t } = useTranslation('operation');

  return (
    <>
      {showProject && (
        <Reveal empty={!task.projectId} width="w-40">
          <ProjectPicker
            variant="ghost"
            className="w-auto max-w-40"
            teamId={task.teamId}
            value={task.projectId}
            display={
              task.projectId ? undefined : (
                <span className="text-muted-foreground">{t('set-project', 'Set project')}</span>
              )
            }
            disabled={disabled}
            onChange={(projectId) => change({ projectId, milestoneId: null })}
          />
        </Reveal>
      )}
      <Reveal empty={!task.targetDate} width="w-32">
        <DateField
          aria-label={t('due-date', 'Due date')}
          variant="field"
          value={isoDayOf(task.targetDate)}
          placeholder={t('due-date', 'Due date')}
          disabled={disabled}
          onSave={(day) => change({ targetDate: fromIsoDay(day) })}
        >
          <IconCalendar aria-hidden className={overdue(task) ? 'text-destructive' : undefined} />
        </DateField>
      </Reveal>
    </>
  );
};

type Props = {
  task: Task;
  team: Team | undefined;
  /** The task's team's statuses: a new status shows its type (and group) at once. */
  statuses: Status[];
  tags: Tag[];
  summary: TaskSummary | undefined;
  wide: boolean;
  /** Projects show unless the list is a project's. */
  showProject: boolean;
  canUpdate: boolean;
};

/** One line of the task list; each property changes in place, the name opens the task. */
export const TaskRow = ({
  task,
  team,
  statuses,
  tags,
  summary,
  wide,
  showProject,
  canUpdate,
}: Props) => {
  const update = useTaskUpdate();
  const openTask = useOpenTask();
  const ref = taskRef(team?.key, task.number);
  const disabled = !canUpdate;

  const change = (changes: RowChanges, shown?: Partial<Task>) =>
    void update.change(task, changes, shown);

  const priority = (
    <PriorityPicker
      variant="ghost"
      className="w-8 shrink-0"
      value={task.priority}
      disabled={disabled}
      iconOnly
      onChange={(next) => change({ priority: next ?? 0 })}
    />
  );

  return (
    <>
      {wide && priority}
      {wide && (
        <span className="w-16 shrink-0 text-xs text-muted-foreground tabular-nums">{ref}</span>
      )}
      <StatusPicker
        variant="ghost"
        className="w-8 shrink-0"
        teamId={task.teamId}
        value={task.statusId}
        disabled={disabled}
        iconOnly
        onChange={(statusId) =>
          change({ statusId }, { statusType: statuses.find((each) => each.id === statusId)?.type })
        }
      />
      <Link
        to={paths.task(task.id)}
        data-task-row={task.id}
        className="min-w-0 flex-1 truncate px-1 font-medium hover:underline"
        onClick={(event) => {
          if (!plainClick(event)) return;
          event.preventDefault();
          openTask(task.id);
        }}
      >
        {!wide && <span className="sr-only">{ref} </span>}
        {task.name}
      </Link>
      <TaskMarks summary={summary} />
      {wide && <RowTags tags={tags} />}
      {!wide && task.priority > 0 && priority}
      {wide && (
        <ProjectAndDue task={task} showProject={showProject} disabled={disabled} change={change} />
      )}
      <MemberPicker
        variant="ghost"
        className="w-8 shrink-0"
        teamIds={[task.teamId]}
        value={task.assigneeId}
        disabled={disabled}
        iconOnly
        onChange={(assigneeId) => change({ assigneeId })}
      />
    </>
  );
};
