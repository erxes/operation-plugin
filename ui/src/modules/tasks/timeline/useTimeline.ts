import { keepPreviousData, useQueries, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { chunks } from '~/lib/chunks.ts';
import { useLive } from '~/lib/live.ts';
import type { Task, TaskFilter } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { type TimelineWindow, windowEnd } from './timelineScale.ts';

/** The tasks whose dates overlap the window; another member's change refetches them. */
export const useScheduledTasks = (
  { sort: _sort, ...filter }: TaskFilter,
  window: TimelineWindow,
) => {
  useLive(['tasks'], [orpc.tasks.schedule.key()]);

  return useQuery({
    ...orpc.tasks.schedule.queryOptions({
      input: { ...filter, from: window.from, to: windowEnd(window) },
    }),
    // Previous and Next keep the bars on screen until the next window loads.
    placeholderData: keepPreviousData,
  });
};

export type Grouping = 'project' | 'milestone' | 'none';

/** A band of rows under one header: a project, a milestone, or every task with no header. */
export type TimelineGroup = {
  key: string;
  name: string;
  /** Where a task made from this group's row goes. */
  projectId?: string;
  /** The project's teams: a task made from its row goes to one of them. */
  projectTeamIds?: string[];
  milestoneId?: string;
  /** The project's or milestone's target date, marked on its header. */
  due: Date | null;
  tasks: Task[];
};

type Named = { id: string; name: string; targetDate: Date | null };

/** What a header says: the record's name, `…` while names load, `unnamed` when they can't. */
type Labels = { none: string; unnamed: string; loading: boolean };

/** Groups in the order their first task starts; tasks with none of them last. */
const groupBy = (
  tasks: Task[],
  keyOf: (task: Task) => string | null,
  named: Map<string, Named>,
  labels: Labels,
) => {
  const groups = new Map<string, Task[]>();

  for (const task of tasks) {
    const key = keyOf(task) ?? '';
    const rows = groups.get(key);

    if (rows) rows.push(task);
    else groups.set(key, [task]);
  }

  return [...groups]
    .toSorted(([a], [b]) => Number(a === '') - Number(b === ''))
    .map(([key, rows]) => ({
      key: key || 'none',
      name: key ? (named.get(key)?.name ?? (labels.loading ? '…' : labels.unnamed)) : labels.none,
      due: named.get(key)?.targetDate ?? null,
      tasks: rows,
    }));
};

/** The groups the rows fall into: by project, by the project's milestones, or none. */
export const useTimelineGroups = (
  tasks: Task[],
  grouping: Grouping,
  projectId: string | undefined,
): TimelineGroup[] => {
  const { t } = useTranslation('operation');
  const projectIds = [...new Set(tasks.flatMap((task) => task.projectId ?? []))].toSorted();

  // A list answers 100 projects at most; up to 500 tasks can name more.
  const projects = useQueries({
    queries: chunks(projectIds, 100).map((ids) => ({
      ...orpc.projects.list.queryOptions({ input: { ids, limit: 100 } }),
      enabled: grouping === 'project',
    })),
  });

  const milestones = useQuery({
    ...orpc.milestones.list.queryOptions({ input: { projectId: projectId ?? '', limit: 100 } }),
    enabled: grouping === 'milestone' && Boolean(projectId),
  });

  if (grouping === 'project') {
    const items = projects.flatMap((query) => query.data?.items ?? []);
    const named = new Map(items.map((project) => [project.id, project]));

    return groupBy(tasks, (task) => task.projectId, named, {
      none: t('no-project', 'No project'),
      unnamed: t('project', 'Project'),
      loading: projects.some((query) => query.isPending),
    }).map((group) => ({
      ...group,
      projectId: group.key === 'none' ? undefined : group.key,
      projectTeamIds: items.find((project) => project.id === group.key)?.teamIds,
    }));
  }

  if (grouping === 'milestone') {
    const named = new Map((milestones.data?.items ?? []).map((item) => [item.id, item]));

    return groupBy(tasks, (task) => task.milestoneId, named, {
      none: t('no-milestone', 'No milestone'),
      unnamed: t('milestone', 'Milestone'),
      loading: milestones.isPending,
    }).map((group) => ({
      ...group,
      projectId,
      milestoneId: group.key === 'none' ? undefined : group.key,
    }));
  }

  return [{ key: 'all', name: '', projectId, due: null, tasks }];
};
