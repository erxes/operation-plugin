import { IconHandStop, IconSubtask } from '@tabler/icons-react';
import { useQueries } from '@tanstack/react-query';
import { cn } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { chunks } from '~/lib/chunks.ts';
import { orpc } from '~/orpc.ts';

/** What a row shows beside a task: its sub-tasks' progress and the open tasks blocking it. */
export type TaskSummary = {
  id: string;
  subTasks: number;
  subTasksClosed: number;
  blockedBy: number;
};

/** The summaries of the tasks shown, 200 a request, by task id. */
export const useTaskSummaries = (ids: string[]) => {
  const results = useQueries({
    queries: chunks([...new Set(ids)].toSorted(), 200).map((part) =>
      orpc.tasks.summaries.queryOptions({ input: { ids: part } }),
    ),
  });

  return new Map(
    results.flatMap((result) => result.data ?? []).map((summary) => [summary.id, summary]),
  );
};

/**
 * "Blocked" while an open task blocks it, and "2/5" for its sub-tasks: nothing for a task with
 * neither, so most rows stay quiet.
 */
export const TaskMarks = ({
  summary,
  className,
}: {
  summary: TaskSummary | undefined;
  className?: string;
}) => {
  const { t } = useTranslation('operation');

  if (!summary || (summary.blockedBy === 0 && summary.subTasks === 0)) return null;

  return (
    <span className={cn('flex shrink-0 items-center gap-2 text-xs', className)}>
      {summary.blockedBy > 0 && (
        <span
          className="flex items-center gap-1 text-destructive"
          title={t('blocked-by-count', 'Blocked by {{count}} open task', {
            count: summary.blockedBy,
          })}
        >
          <IconHandStop aria-hidden className="size-3.5" />
          {t('blocked', 'Blocked')}
        </span>
      )}
      {summary.subTasks > 0 && (
        <span
          className="flex items-center gap-1 text-muted-foreground tabular-nums"
          title={t('sub-tasks-closed', '{{closed}} of {{count}} sub-tasks closed', {
            closed: summary.subTasksClosed,
            count: summary.subTasks,
          })}
        >
          <IconSubtask aria-hidden className="size-3.5" />
          {summary.subTasksClosed}/{summary.subTasks}
        </span>
      )}
    </span>
  );
};
