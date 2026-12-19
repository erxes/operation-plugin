import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast, useConfirm, useOpenRecord, useRecordPanel } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useClipboard } from '~/lib/clipboard.ts';
import { taskRef } from '~/lib/format.ts';
import { useMe } from '~/lib/me.ts';
import { useMutationHandlers } from '~/lib/mutations.ts';
import type { Task, Team } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { PROJECT_TYPE } from '@/projects/record/projectRecord.ts';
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

/** Duplicate: the copy opens on top in core's panel, with the task's custom field values. */
const useDuplicate = (task: Task) => {
  const { t } = useTranslation('operation');
  const { open } = useOpenRecord();
  const openCycleId = useOpenCycleId(task);

  const copy = useMutation(
    orpc.tasks.create.mutationOptions(
      useMutationHandlers([orpc.tasks.key()], () => done(t('task-copied', 'Task copied'))),
    ),
  );

  // Field values go through core's check, as on the Fields tab.
  const copyProperties = async (id: string) => {
    try {
      const values = await orpc.tasks.properties.call({ id: task.id });

      if (Object.keys(values).length) await orpc.tasks.setProperties.call({ id, patch: values });
    } catch {
      toast({
        variant: 'destructive',
        title: t('properties-not-copied', 'The copy’s custom fields could not be saved'),
      });
    }
  };

  const duplicate = async () => {
    const name = t('task-copy-name', '{{name}} (Copy)', { name: task.name }).slice(0, 500);

    // A refused copy is told by the mutation's handlers.
    const created = await copy
      .mutateAsync({ ...copyFields(task, name), cycleId: await openCycleId() })
      .catch(() => undefined);

    if (!created) return;

    await copyProperties(created.id);
    open({ contentType: TASK_TYPE, contentId: created.id });
  };

  return { copy, duplicate };
};

/** Archive (with its sub-tasks) or restore; the panel stays open on an archived task. */
const useArchive = (task: Task) => {
  const { t } = useTranslation('operation');

  const archive = useMutation(
    orpc.tasks.archive.mutationOptions(
      useMutationHandlers([orpc.tasks.key()], () => done(t('task-archived', 'Task archived'))),
    ),
  );

  const restore = useMutation(
    orpc.tasks.restore.mutationOptions(
      useMutationHandlers([orpc.tasks.key()], () => done(t('task-restored', 'Task restored'))),
    ),
  );

  return {
    archive: task.archivedAt ? restore : archive,
    toggleArchived: () => (task.archivedAt ? restore : archive).mutate({ ids: [task.id] }),
  };
};

/** Whether the member follows the task, and following or stopping. */
const useFollow = (task: Task) => {
  const me = useMe();
  const input = { input: { id: task.id } };
  const subscribers = useQuery(orpc.tasks.subscribers.queryOptions(input));
  const keys = [orpc.tasks.subscribers.key(input)];
  const subscribe = useMutation(orpc.tasks.subscribe.mutationOptions(useMutationHandlers(keys)));

  const unsubscribe = useMutation(
    orpc.tasks.unsubscribe.mutationOptions(useMutationHandlers(keys)),
  );

  const following = Boolean(me.userId && subscribers.data?.memberIds.includes(me.userId));

  return {
    following,
    toggleFollowing: () => (following ? unsubscribe : subscribe).mutate({ id: task.id }),
  };
};

/**
 * A copy and a converted task's project open on top in core's panel. A deleted task leaves it:
 * back to the record under it, or, on its own page, to its list.
 */
export const useTaskActions = (task: Task, team: Team) => {
  const { t } = useTranslation('operation');
  const { confirm } = useConfirm();
  const { open } = useOpenRecord();
  const panel = useRecordPanel();
  const me = useMe();

  const remove = useMutation(
    orpc.tasks.remove.mutationOptions(
      useMutationHandlers([orpc.tasks.key()], () => {
        done(t('task-deleted', 'Task deleted'));
        panel?.dismiss();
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

  const clipboard = useClipboard();
  const { copy, duplicate } = useDuplicate(task);
  const { archive, toggleArchived } = useArchive(task);
  const { following, toggleFollowing } = useFollow(task);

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
        ref: taskRef(team.key, task.number),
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
    archive,
    toggleArchived,
    following,
    toggleFollowing,
  };
};
