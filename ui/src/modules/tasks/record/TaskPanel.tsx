import { contactQueries } from '@erxes/core-contract/client';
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
import {
  Command,
  ContactLink,
  Skeleton,
  TextField,
  type TRecordSlotProps,
  useOpenRecord,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { StatusPicker } from '~/components/pickers.tsx';
import { RecordMenu } from '~/components/RecordMenu.tsx';
import { linkTo } from '~/lib/clipboard.ts';
import { taskRef } from '~/lib/format.ts';
import { useMe } from '~/lib/me.ts';
import type { Task, Team } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { PROJECT_TYPE } from '@/projects/record/projectRecord.ts';
import { useTaskActions } from '@/tasks/useTaskActions.ts';
import { TriageMenuItems } from '@/triages/record/TriageButtons.tsx';
import { TriageCard } from '@/triages/record/TriageCard.tsx';
import { isWaiting } from '@/triages/record/triageRecord.ts';
import { ArchivedNote } from './TaskLinks.tsx';
import { taskPath, useTask, useTaskSave } from './taskRecord.ts';

/** The task's name, renamed in place (click, Enter saves, Escape cancels). */
export const TaskTitle = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const { task } = useTask(contentId);
  const { save } = useTaskSave(contentId);

  if (!task) return <Skeleton className="h-5 w-40" />;

  if (!me.can('task.update')) return task.name;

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

/** Under the name: the task's key, its status to change, and whom it is for, one click away. */
export const TaskSubtitle = ({ contentId }: TRecordSlotProps) => {
  const me = useMe();
  const { task, team } = useTask(contentId);
  const { save } = useTaskSave(contentId);

  if (!task || !team) return null;

  return (
    <>
      <span className="text-muted-foreground tabular-nums">{taskRef(team.key, task.number)}</span>
      <StatusPicker
        variant="outline"
        className="w-auto"
        disabled={!me.can('task.update')}
        teamId={task.teamId}
        value={task.statusId}
        onChange={(statusId) => save({ statusId })}
      />
      {task.customerId && (
        <ContactLink
          contentType="core:customer"
          contentId={task.customerId}
          contacts={contactQueries}
        />
      )}
      {task.companyId && (
        <ContactLink
          contentType="core:company"
          contentId={task.companyId}
          contacts={contactQueries}
        />
      )}
    </>
  );
};

/** Above the fields: a request's decision while it waits in triage, and an archived task's note. */
export const TaskSummary = ({ contentId }: TRecordSlotProps) => {
  const me = useMe();
  const { task } = useTask(contentId);

  if (!task) return null;

  return (
    <>
      <TriageCard task={task} />
      <ArchivedNote task={task} disabled={!me.can('task.update')} />
    </>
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
 * waiting in triage lists its decisions first. Its card above the fields has the buttons.
 */
export const TaskActions = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('operation');
  const { task, team } = useTask(contentId);

  if (!task || !team) return null;

  const waiting = isWaiting(task);

  return (
    <RecordMenu label={t('task-actions', 'Task actions')}>
      {(run) => (
        <>
          {waiting && <TriageMenuItems task={task} run={run} />}
          <TaskMenuItems task={task} team={team} run={run} />
        </>
      )}
    </RecordMenu>
  );
};
