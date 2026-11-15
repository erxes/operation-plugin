import { IconBriefcase, IconLink } from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Button, buttonVariants } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { paths } from '../layout/paths.ts';
import { useLive } from '../lib/live.ts';
import { useMutationHandlers } from '../lib/mutations.ts';
import type { Task, TaskChanges, Team } from '../lib/types.ts';
import { orpc } from '../orpc.ts';
import { TaskMenu } from './TaskMenu.tsx';
import { useClipboard } from './useTaskActions.ts';
import type { TaskPanelControls } from './useTaskPanel.ts';

// What the task page and the task panel share.

/** The task and its team, kept live. */
export const useTaskRecord = (taskId: string) => {
  const task = useQuery(orpc.tasks.get.queryOptions({ input: { id: taskId } }));

  const team = useQuery({
    ...orpc.teams.get.queryOptions({ input: { id: task.data?.teamId ?? '' } }),
    enabled: Boolean(task.data),
  });

  useLive(
    [`task.${taskId}`],
    [orpc.tasks.get.key({ input: { id: taskId } }), orpc.activities.key()],
  );

  return {
    task: task.data,
    team: team.data,
    error: task.error ?? team.error,
    retry: () => void task.refetch(),
  };
};

/** Saves a change to the task; `update` says how the last save went. */
export const useTaskSave = (task: Task) => {
  const keys = [orpc.tasks.key(), orpc.activities.key(), orpc.projects.key(), orpc.cycles.key()];
  const update = useMutation(orpc.tasks.update.mutationOptions(useMutationHandlers(keys)));

  return { update, save: (changes: TaskChanges) => update.mutate({ id: task.id, ...changes }) };
};

/** Saving, saved or failed, beside the name. */
export const SaveState = ({
  update,
}: {
  update: { isPending: boolean; isSuccess: boolean; isError: boolean };
}) => {
  const { t } = useTranslation('operation');

  return (
    <output className="shrink-0 text-xs text-muted-foreground" aria-live="polite">
      {update.isPending
        ? t('saving', 'Saving…')
        : update.isSuccess
          ? t('saved', 'Saved')
          : update.isError
            ? t('save-failed', 'Could not save')
            : ''}
    </output>
  );
};

/** Copy URL, the project the task became, the menu, then any of the caller's own. */
export const TaskActions = ({
  task,
  team,
  panel,
  children,
}: {
  task: Task;
  team: Team;
  panel?: TaskPanelControls;
  children?: ReactNode;
}) => {
  const { t } = useTranslation('operation');
  const clipboard = useClipboard();

  const converted = useQuery(
    orpc.projects.convertedFrom.queryOptions({ input: { taskId: task.id } }),
  );

  return (
    <div className="flex items-center gap-1">
      <Button
        variant="ghost"
        size="icon"
        aria-label={t('copy-url', 'Copy URL')}
        onClick={() => void clipboard(new URL(paths.task(task.id), window.location.origin).href)}
      >
        <IconLink />
      </Button>
      {converted.data && (
        <Link
          to={paths.project(converted.data.id)}
          className={buttonVariants({ variant: 'outline' })}
        >
          <IconBriefcase />
          {t('open-project', 'Open project')}
        </Link>
      )}
      <TaskMenu task={task} team={team} converted={Boolean(converted.data)} panel={panel} />
      {children}
    </div>
  );
};
