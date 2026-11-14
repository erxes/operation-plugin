import { IconChecklist } from '@tabler/icons-react';
import { Button, Skeleton } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { EmptyState } from '../components/States.tsx';
import { useStored } from '../lib/stored.ts';
import type { Status, Task } from '../lib/types.ts';
import { type TaskGroup, TaskGroupSection } from './TaskGroup.tsx';
import type { RowLookups } from './useRowLookups.ts';
import type { Selection } from './useSelection.ts';
import type { RowChanges } from './useTaskChanges.ts';

export type ListProps = {
  groups: TaskGroup[];
  grouped: boolean;
  lookups: RowLookups;
  selection: Selection;
  wide: boolean;
  showProject: boolean;
  canUpdate: boolean;
  onCreate?: (status: Status) => void;
  onChange: (task: Task, changes: RowChanges) => void;
};

/** Tasks in groups (by status when sorted by status), each folding away. */
export const TaskList = ({ groups, grouped, selection, ...rest }: ListProps) => {
  const [collapsed, setCollapsed] = useStored(
    'operation.tasks.collapsed',
    z.array(z.string().max(80)).max(200),
    [],
  );

  const folded = (key: string) => grouped && collapsed.includes(key);

  // A shift-click range runs over the rows as shown: group by group, folded ones skipped.
  const rows = groups.filter((group) => !folded(group.key)).flatMap((group) => group.tasks);

  const shownSelection: Selection = {
    ...selection,
    toggle: (id, range) =>
      selection.toggle(
        id,
        range,
        rows.map((task) => task.id),
      ),
  };

  return (
    <div data-task-list>
      {groups.map((group) => (
        <TaskGroupSection
          key={group.key}
          group={group}
          grouped={grouped}
          collapsed={collapsed.includes(group.key)}
          selection={shownSelection}
          onCollapse={(fold) =>
            setCollapsed(
              fold ? [...collapsed, group.key] : collapsed.filter((key) => key !== group.key),
            )
          }
          {...rest}
        />
      ))}
    </div>
  );
};

/** "12 of 80 tasks" and, while more pages wait, the button that loads the next. */
export const ListFooter = ({
  shown,
  total,
  more,
  loading,
  onMore,
}: {
  shown: number;
  total: number;
  more: boolean;
  loading: boolean;
  onMore: () => void;
}) => {
  const { t } = useTranslation('operation');

  return (
    <footer className="flex items-center justify-between gap-2 p-3 text-xs text-muted-foreground">
      <span aria-live="polite">
        {t('showing-tasks', '{{shown}} of {{count}} tasks', { shown, count: total })}
      </span>
      {more && (
        <Button variant="outline" size="sm" disabled={loading} onClick={onMore}>
          {loading ? t('loading', 'Loading…') : t('load-more', 'Load more')}
        </Button>
      )}
    </footer>
  );
};

export const ListSkeleton = () => (
  <div className="flex flex-col gap-2 p-3" aria-busy>
    {Array.from({ length: 8 }, (_, index) => (
      <Skeleton key={`row-${String(index)}`} className="h-8" />
    ))}
  </div>
);

export const NoTasks = ({
  action,
  filtered,
  onClear,
}: {
  action?: ReactNode;
  filtered: boolean;
  onClear: () => void;
}) => {
  const { t } = useTranslation('operation');

  return filtered ? (
    <EmptyState
      icon={<IconChecklist />}
      title={t('no-matching-tasks', 'No tasks match these filters')}
      description={t('no-matching-tasks-hint', 'Clear a filter to see more.')}
      action={
        <Button variant="outline" onClick={onClear}>
          {t('clear-filters', 'Clear filters')}
        </Button>
      }
    />
  ) : (
    <EmptyState
      icon={<IconChecklist />}
      title={t('no-tasks', 'No tasks yet')}
      description={t('no-tasks-hint', 'Tasks you create or are given show up here.')}
      action={action}
    />
  );
};
