import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast, useConfirm, useOpenRecord, usePanelExpanded } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { taskRef } from '../lib/format.ts';
import { paths } from '../layout/paths.ts';
import { useMe } from '../lib/me.ts';
import { useMutationHandlers } from '../lib/mutations.ts';
import type { Task, Team } from '../lib/types.ts';
import { orpc } from '../orpc.ts';
import { PROJECT_TYPE } from '../projects/record/projectRecord.ts';
import { TASK_TYPE } from './record/taskRecord.ts';

const copyFields = (task: Task, name: string) => ({
  teamId: task.teamId,
  name: name,
  description: task.description,
  statusId: task.statusId,
  priority: task.priority,
  assigneeId: task.assigneeId,
  projectId: task.projectId,
  milestoneId: task.milestoneId,
  cycleId: task.cycleId,
  startDate: task.startDate,
  targetDate: task.targetDate,
  estimatePoint: task.estimatePoint,
  tagIds: task.tagIds,
  customerId: task.customerId,
  companyId: task.companyId,
  propertiesData: task.propertiesData,
});

const done = (title: string) => toast({ title });

/** The task's cycle for a copy, when it still takes tasks: a completed (or deleted) one would refuse it. */
const useOpenCycleId = (task: Task) => {
  const queryClient = useQueryClient();

  return async () => {
    if (!task.cycleId) return null;

    try {
      const cycle = await queryClient.query(
        orpc.cycles.get.queryOptions({ input: { id: task.cycleId } }),
      );

      return cycle.isCompleted ? null : cycle.id;
    } catch {
      return null;
    }
  };
};

/** Copies text, with a toast either way. */
export const useClipboard = () => {
  const { t } = useTranslation('operation');

  return async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      done(t('copied-to-clipboard', 'Copied to clipboard'));
    } catch (error) {
      toast({
        variant: 'destructive',
        title: t('copy-failed', 'Could not copy'),
        description:
          error instanceof Error
            ? error.message
            : t('clipboard-unavailable', 'Clipboard unavailable'),
      });
    }
  };
};

/**
 * A copy and a converted task's project open on top in core's panel. A deleted task's own
 * page goes back to its team's tasks; core's panel has no way for a slot to close it.
 */
export const useTaskActions = (task: Task, team: Team) => {
  const { t } = useTranslation('operation');
  const navigate = useNavigate();
  const { confirm } = useConfirm();
  const { open } = useOpenRecord();
  const expanded = usePanelExpanded();
  const me = useMe();

  const remove = useMutation(
    orpc.tasks.remove.mutationOptions(
      useMutationHandlers([orpc.tasks.key()], () => {
        done(t('task-deleted', 'Task deleted'));

        if (expanded) void navigate(paths.teamTasks(task.teamId));
      }),
    ),
  );

  const convert = useMutation(
    orpc.projects.create.mutationOptions(
      useMutationHandlers([orpc.projects.key()], () =>
        done(t('task-converted', 'Task converted to project')),
      ),
    ),
  );

  const copy = useMutation(
    orpc.tasks.create.mutationOptions(
      useMutationHandlers([orpc.tasks.key()], () => done(t('task-copied', 'Task copied'))),
    ),
  );

  const clipboard = useClipboard();
  const openCycleId = useOpenCycleId(task);

  const duplicate = async () => {
    const name = t('task-copy-name', '{{name}} (Copy)', { name: task.name }).slice(0, 500);

    copy.mutate(
      { ...copyFields(task, name), cycleId: await openCycleId() },
      {
        onSuccess: (created) => open({ contentType: TASK_TYPE, contentId: created.id }),
      },
    );
  };

  const convertTask = () =>
    convert.mutate(
      {
        name: task.name,
        description: task.description,
        teamIds: [task.teamId],
        priority: task.priority,
        leadId: task.assigneeId,
        convertedFromId: task.id,
      },
      { onSuccess: (project) => open({ contentType: PROJECT_TYPE, contentId: project.id }) },
    );

  const deleteTask = () =>
    void confirm({
      message: t('delete-task-confirm', 'Delete {{ref}}? This cannot be undone.', {
        ref: taskRef(team.name, task.number),
      }),
    }).then(
      () => remove.mutate({ id: task.id }),
      () => undefined,
    );

  return {
    t,
    me,
    remove,
    convert,
    copy,
    clipboard,
    duplicate,
    convertTask,
    deleteTask,
  };
};
