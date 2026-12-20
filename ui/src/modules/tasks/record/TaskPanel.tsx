import {
  IconArchive,
  IconBell,
  IconBellOff,
  IconBriefcase,
  IconCopy,
  IconLink,
  IconTrash,
} from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Command, Skeleton, TextField, type TRecordSlotProps, useOpenRecord } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { RecordMenu } from '~/components/RecordMenu.tsx';
import { linkTo } from '~/lib/clipboard.ts';
import { taskRef } from '~/lib/format.ts';
import { useMe } from '~/lib/me.ts';
import type { Task, Team } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { PROJECT_TYPE } from '@/projects/record/projectRecord.ts';
import { useTaskActions } from '@/tasks/useTaskActions.ts';
import { TriageButtons, TriageMenuItems } from '@/triages/record/TriageButtons.tsx';
import { isWaiting } from '@/triages/record/triageRecord.ts';
import { taskPath, useTask, useTaskSave } from './taskRecord.ts';

/** The panel header's title: the task's name, renamed in place (click, Enter saves, Escape cancels). */
export const TaskTitle = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const { task } = useTask(contentId);
  const { save } = useTaskSave(contentId);

  if (!task) return <Skeleton className="h-4 w-32" />;

  if (!me.can('task.update')) return <span className="truncate">{task.name}</span>;

  return (
    <TextField
      scope={`operation-task.${task.id}.name`}
      value={task.name}
      placeholder={t('name', 'Name')}
      variant="title"
      onSave={(next) => {
        if (next.trim() && next.trim() !== task.name) save({ name: next.trim() });
      }}
    />
  );
};

/**
 * The menu's items: copy the link or the ID, make a copy, convert to a project, subscribe,
 * archive, delete.
 */
const TaskMenuItems = ({
  task,
  team,
  run,
}: {
  task: Task;
  team: Team;
  run: (action: () => void) => () => void;
}) => {
  const {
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
  } = useTaskActions(task, team);

  const { open } = useOpenRecord();

  const converted = useQuery(
    orpc.projects.convertedFrom.queryOptions({ input: { taskId: task.id } }),
  );

  return (
    <>
      <Command.Item onSelect={run(() => void clipboard(linkTo(taskPath(task.id))))}>
        <IconLink />
        {t('copy-link', 'Copy link')}
      </Command.Item>
      <Command.Item onSelect={run(() => void clipboard(taskRef(team.key, task.number)))}>
        <IconCopy />
        {t('copy-id', 'Copy ID')}
      </Command.Item>
      {me.can('task.create') && (
        <Command.Item disabled={copy.isPending} onSelect={run(() => void duplicate())}>
          <IconCopy />
          {t('make-a-copy', 'Make a copy')}
        </Command.Item>
      )}
      {converted.data ? (
        <Command.Item
          onSelect={run(() =>
            open({ contentType: PROJECT_TYPE, contentId: converted.data?.id ?? '' }),
          )}
        >
          <IconBriefcase />
          {t('open-project', 'Open project')}
        </Command.Item>
      ) : (
        me.can('project.create') && (
          <Command.Item disabled={convert.isPending} onSelect={run(convertTask)}>
            <IconBriefcase />
            {t('convert-to-project', 'Convert to project')}
          </Command.Item>
        )
      )}
      <Command.Item onSelect={run(toggleFollowing)}>
        {following ? <IconBellOff /> : <IconBell />}
        {following ? t('unsubscribe', 'Unsubscribe') : t('subscribe', 'Subscribe')}
      </Command.Item>
      {me.can('task.update') && (
        <Command.Item disabled={archive.isPending} onSelect={run(toggleArchived)}>
          <IconArchive />
          {task.archivedAt ? t('restore-task', 'Restore task') : t('archive-task', 'Archive task')}
        </Command.Item>
      )}
      {me.can('task.remove') && (
        <Command.Item variant="destructive" disabled={remove.isPending} onSelect={run(deleteTask)}>
          <IconTrash />
          {t('delete-task', 'Delete task')}
        </Command.Item>
      )}
    </>
  );
};

/**
 * The header's menu, drawn as core's contact menu (a command list under the dots); a request
 * waiting in triage has Accept and Decline beside it.
 */
export const TaskActions = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('operation');
  const { task, team } = useTask(contentId);

  if (!task || !team) return null;

  const waiting = isWaiting(task);

  return (
    <div className="flex items-center gap-1">
      {waiting && <TriageButtons task={task} />}
      <RecordMenu label={t('task-actions', 'Task actions')}>
        {(run) => (
          <>
            {waiting && <TriageMenuItems task={task} run={run} />}
            <TaskMenuItems task={task} team={team} run={run} />
          </>
        )}
      </RecordMenu>
    </div>
  );
};
