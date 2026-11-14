import { IconChevronDown, IconChevronRight, IconPlus } from '@tabler/icons-react';
import { Button, Checkbox, cn } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { StatusIcon } from '../components/icons.tsx';
import type { Status, Task } from '../lib/types.ts';
import { TaskRow } from './TaskRow.tsx';
import type { RowLookups } from './useRowLookups.ts';
import type { Selection } from './useSelection.ts';
import type { RowChanges } from './useTaskChanges.ts';

/** A run of tasks sharing a status (one team) or a status type (several). */
export type TaskGroup = {
  key: string;
  name: string;
  type: number;
  color: string;
  /** The status a "+" in the header starts a new task in. */
  status?: Status;
  tasks: Task[];
};

type Props = {
  group: TaskGroup;
  /** False when sorted by date: one ungrouped list. */
  grouped: boolean;
  collapsed: boolean;
  onCollapse: (collapsed: boolean) => void;
  lookups: RowLookups;
  selection: Selection;
  wide: boolean;
  showProject: boolean;
  canUpdate: boolean;
  onCreate?: (status: Status) => void;
  onChange: (task: Task, changes: RowChanges) => void;
};

const GroupHeader = ({
  group,
  collapsed,
  onCollapse,
  selection,
  wide,
  onCreate,
}: Pick<Props, 'group' | 'collapsed' | 'onCollapse' | 'selection' | 'wide' | 'onCreate'>) => {
  const { t } = useTranslation('operation');
  const ids = group.tasks.map((task) => task.id);
  const picked = ids.filter((id) => selection.has(id)).length;
  const { status } = group;

  return (
    <h2 className="group sticky top-0 z-10 flex h-9 items-center gap-1 border-b bg-muted px-2 text-xs font-medium">
      <span
        className={cn(
          'flex h-9 w-8 shrink-0 items-center justify-center',
          wide && !picked && 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100',
        )}
      >
        <Checkbox
          checked={picked > 0 && picked === ids.length}
          indeterminate={picked > 0 && picked < ids.length}
          aria-label={t('select-group', 'Select all in {{name}}', { name: group.name })}
          onClick={() => selection.toggleAll(ids)}
        />
      </span>
      <Button
        variant="ghost"
        size="sm"
        aria-expanded={!collapsed}
        onClick={() => onCollapse(!collapsed)}
      >
        {collapsed ? <IconChevronRight aria-hidden /> : <IconChevronDown aria-hidden />}
        <StatusIcon type={group.type} color={group.color} />
        {group.name}
        <span className="text-muted-foreground tabular-nums">{group.tasks.length}</span>
      </Button>
      {onCreate && status && (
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
  );
};

export const TaskGroupSection = ({
  group,
  grouped,
  collapsed,
  lookups,
  selection,
  wide,
  showProject,
  canUpdate,
  onChange,
  ...header
}: Props) => (
  <section aria-label={grouped ? group.name : undefined}>
    {grouped && (
      <GroupHeader
        group={group}
        collapsed={collapsed}
        selection={selection}
        wide={wide}
        {...header}
      />
    )}
    {!(grouped && collapsed) && (
      <ul>
        {group.tasks.map((task) => (
          <TaskRow
            key={task.id}
            task={task}
            team={lookups.teams.get(task.teamId)}
            tags={task.tagIds.flatMap((id) => lookups.tagsById.get(id) ?? [])}
            wide={wide}
            showProject={showProject}
            canUpdate={canUpdate}
            selected={selection.has(task.id)}
            selecting={selection.ids.length > 0}
            onSelect={(range) => selection.toggle(task.id, range)}
            onChange={(changes) => onChange(task, changes)}
          />
        ))}
      </ul>
    )}
  </section>
);
