import { IconChecklist } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Button, Skeleton } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StatusIcon } from '../components/icons.tsx';
import { EmptyState, ErrorState } from '../components/States.tsx';
import { useMembers } from '../lib/members.ts';
import {
  STATUS_TYPE_COLORS,
  STATUS_TYPE_LABELS,
  type Task,
  type TaskFilter,
} from '../lib/types.ts';
import { orpc } from '../orpc.ts';
import { TaskRow } from './TaskRow.tsx';
import { useTasks, useTeamsById } from './useTasks.ts';

type TaskGroup = { key: string; type: number; tasks: Task[] };

/** Consecutive tasks of one status type: the API sorts by type first. */
const groupByType = (tasks: Task[]) => {
  const groups: TaskGroup[] = [];

  for (const task of tasks) {
    const last = groups.at(-1);

    if (last?.type === task.statusType) last.tasks.push(task);
    // A type can come back after another, so the first task names the group.
    else groups.push({ key: task.id, type: task.statusType, tasks: [task] });
  }

  return groups;
};

/** Teams, assignees, tags and project names the rows show. */
const useRowLookups = (tasks: Task[], filter: TaskFilter) => {
  const teams = useTeamsById();
  const members = useMembers(tasks.map((task) => task.assigneeId));
  const tags = useQuery(orpc.tags.list.queryOptions({ input: {} }));
  const tagsById = new Map((tags.data ?? []).map((tag) => [tag.id, tag]));
  const projectIds = [...new Set(tasks.flatMap((task) => task.projectId ?? []))];

  const projects = useQuery({
    ...orpc.projects.list.queryOptions({ input: { ids: projectIds, limit: 100 } }),
    enabled: projectIds.length > 0 && !filter.projectId,
  });

  const projectNames = new Map((projects.data?.items ?? []).map((p) => [p.id, p.name]));

  return { teams, members, tagsById, projectNames };
};

const TaskGroupSection = ({
  group,
  grouped,
  filter,
  lookups: { teams, members, tagsById, projectNames },
}: {
  group: TaskGroup;
  grouped: boolean;
  filter: TaskFilter;
  lookups: ReturnType<typeof useRowLookups>;
}) => {
  const { t } = useTranslation('operation');
  const [key, english] = STATUS_TYPE_LABELS[group.type] ?? ['', ''];

  return (
    <section aria-label={grouped ? t(key, english) : undefined}>
      {grouped && (
        <h2 className="sticky top-0 z-10 flex h-9 items-center gap-2 border-b bg-muted px-3 text-xs font-medium">
          <StatusIcon type={group.type} color={STATUS_TYPE_COLORS[group.type]} />
          {t(key, english)}
          <span className="text-muted-foreground tabular-nums">{group.tasks.length}</span>
        </h2>
      )}
      <ul>
        {group.tasks.map((task) => (
          <TaskRow
            key={task.id}
            task={task}
            team={teams.get(task.teamId)}
            assignee={task.assigneeId ? members.get(task.assigneeId) : undefined}
            tags={task.tagIds.flatMap((id) => tagsById.get(id) ?? [])}
            projectName={filter.projectId ? undefined : projectNames.get(task.projectId ?? '')}
          />
        ))}
      </ul>
    </section>
  );
};

/** Tasks matching `filter`, grouped by status type when sorted by status. */
export const TaskList = ({ filter, empty }: { filter: TaskFilter; empty: ReactNode }) => {
  const { t } = useTranslation('operation');
  const query = useTasks(filter);
  const tasks = query.data?.pages.flatMap((page) => page.items) ?? [];
  const total = query.data?.pages[0]?.totalCount ?? 0;
  const lookups = useRowLookups(tasks, filter);

  if (query.error) return <ErrorState error={query.error} retry={() => void query.refetch()} />;

  if (query.isPending) {
    return (
      <div className="flex flex-col gap-2 p-3" aria-busy>
        {Array.from({ length: 8 }, (_, index) => (
          <Skeleton key={index} className="h-8" />
        ))}
      </div>
    );
  }

  if (!tasks.length) return <>{empty}</>;

  const grouped = filter.sort === undefined || filter.sort === 'status';
  const groups = grouped ? groupByType(tasks) : [{ key: 'all', type: 0, tasks }];

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      {groups.map((group) => (
        <TaskGroupSection
          key={group.key}
          group={group}
          grouped={grouped}
          filter={filter}
          lookups={lookups}
        />
      ))}
      <footer className="flex items-center justify-between gap-2 p-3 text-xs text-muted-foreground">
        <span>
          {t('showing-tasks', '{{shown}} of {{count}} tasks', {
            shown: tasks.length,
            count: total,
          })}
        </span>
        {query.hasNextPage && (
          <Button
            variant="outline"
            size="sm"
            disabled={query.isFetchingNextPage}
            onClick={() => void query.fetchNextPage()}
          >
            {t('load-more', 'Load more')}
          </Button>
        )}
      </footer>
    </div>
  );
};

export const NoTasks = ({ action, filtered }: { action?: ReactNode; filtered: boolean }) => {
  const { t } = useTranslation('operation');

  return filtered ? (
    <EmptyState
      icon={<IconChecklist />}
      title={t('no-matching-tasks', 'No tasks match these filters')}
      description={t('no-matching-tasks-hint', 'Clear a filter to see more.')}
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
