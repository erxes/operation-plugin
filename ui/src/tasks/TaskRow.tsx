import { Badge, Checkbox, cn } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ColorMark } from '../components/ColorMark.tsx';
import { StatusPicker } from '../components/pickers.tsx';
import { paths } from '../layout/paths.ts';
import { taskRef } from '../lib/format.ts';
import type { Status, Tag, Task, Team } from '../lib/types.ts';
import { PriorityCell, RowCells } from './RowCells.tsx';
import type { RowChanges } from './useTaskChanges.ts';

/** What a row shows until the API answers: a new status also moves the task's group. */
export const shownChange = (changes: RowChanges, statuses: Status[]): Partial<Task> => {
  const status = statuses.find((candidate) => candidate.id === changes.statusId);

  return status ? { statusType: status.type } : {};
};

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

type Props = {
  task: Task;
  team: Team | undefined;
  tags: Tag[];
  wide: boolean;
  /** Projects show unless the list is a project's. */
  showProject: boolean;
  canUpdate: boolean;
  selected: boolean;
  /** Some task is selected: every row shows its checkbox. */
  selecting: boolean;
  onSelect: (range: boolean) => void;
  onChange: (changes: RowChanges) => void;
};

/** One line of a task list; each property changes in place, the title opens the task. */
export const TaskRow = ({
  task,
  team,
  tags,
  wide,
  showProject,
  canUpdate,
  selected,
  selecting,
  onSelect,
  onChange,
}: Props) => {
  const { t } = useTranslation('operation');
  const ref = taskRef(team?.name, task.number);

  return (
    <li
      data-task-row={task.id}
      className={cn(
        'group flex h-11 items-center gap-1 border-b px-2 text-sm hover:bg-accent/50',
        selected && 'bg-primary/5',
      )}
    >
      {/* A label, so a tap anywhere in the cell toggles the box. */}
      <label
        htmlFor={`select-${task.id}`}
        className={cn(
          'flex h-11 w-8 shrink-0 cursor-pointer items-center justify-center',
          wide && !selecting && 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100',
        )}
      >
        <Checkbox
          id={`select-${task.id}`}
          checked={selected}
          aria-label={t('select-task', 'Select {{ref}}', { ref })}
          // Fires for a click on the box and for a tap anywhere on its label.
          onCheckedChange={(_checked, { event }) => {
            const range = event instanceof MouseEvent && event.shiftKey;

            // Shift-click picks a range of rows, not their text.
            if (range) window.getSelection()?.removeAllRanges();

            onSelect(range);
          }}
        />
      </label>
      {wide && <PriorityCell task={task} disabled={!canUpdate} onChange={onChange} />}
      {wide && (
        <span className="w-16 shrink-0 text-xs text-muted-foreground tabular-nums">{ref}</span>
      )}
      <StatusPicker
        teamId={task.teamId}
        value={task.statusId}
        onChange={(statusId) => onChange({ statusId })}
        variant="ghost"
        className="w-8 shrink-0"
        disabled={!canUpdate}
        iconOnly
      />
      <Link
        to={paths.task(task.id)}
        data-row-link
        className="min-w-0 flex-1 truncate px-1 font-medium hover:underline"
      >
        {!wide && <span className="sr-only">{ref} </span>}
        {task.name}
      </Link>
      {wide && <RowTags tags={tags} />}
      {!wide && task.priority > 0 && (
        <PriorityCell task={task} disabled={!canUpdate} onChange={onChange} />
      )}
      <RowCells
        task={task}
        disabled={!canUpdate}
        wide={wide}
        showProject={showProject}
        onChange={onChange}
      />
    </li>
  );
};
