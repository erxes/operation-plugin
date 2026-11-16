import { IconBriefcase, IconCopy, IconDots, IconLink, IconTrash } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import {
  Button,
  Command,
  Popover,
  Skeleton,
  TextField,
  type TRecordSlotProps,
  useOpenRecord,
} from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { taskRef } from '../../lib/format.ts';
import { useMe } from '../../lib/me.ts';
import type { Task, Team } from '../../lib/types.ts';
import { orpc } from '../../orpc.ts';
import { PROJECT_TYPE } from '../../projects/record/projectRecord.ts';
import { useTaskActions } from '../useTaskActions.ts';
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

/** The menu's items: copy the link or the ID, make a copy, convert to a project, delete. */
const TaskMenuItems = ({ task, team, close }: { task: Task; team: Team; close: () => void }) => {
  const { t, me, remove, convert, copy, clipboard, duplicate, convertTask, deleteTask } =
    useTaskActions(task, team);

  const { open } = useOpenRecord();

  const converted = useQuery(
    orpc.projects.convertedFrom.queryOptions({ input: { taskId: task.id } }),
  );

  const run = (action: () => void) => () => {
    close();
    action();
  };

  return (
    <Command.Group>
      <Command.Item
        onSelect={run(
          () => void clipboard(new URL(taskPath(task.id), window.location.origin).href),
        )}
      >
        <IconLink />
        {t('copy-link', 'Copy link')}
      </Command.Item>
      <Command.Item onSelect={run(() => void clipboard(taskRef(team.name, task.number)))}>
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
      {me.can('task.remove') && (
        <Command.Item variant="destructive" disabled={remove.isPending} onSelect={run(deleteTask)}>
          <IconTrash />
          {t('delete-task', 'Delete task')}
        </Command.Item>
      )}
    </Command.Group>
  );
};

/** The header's menu, drawn as core's contact menu (a command list under the dots). */
export const TaskActions = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('operation');
  const [open, setOpen] = useState(false);
  const { task, team } = useTask(contentId);

  if (!task || !team) return null;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        render={
          <Button
            variant="ghost"
            size="icon"
            className="size-7"
            aria-label={t('task-actions', 'Task actions')}
            title={t('task-actions', 'Task actions')}
          />
        }
      >
        <IconDots className="size-4" />
      </Popover.Trigger>
      <Popover.Content
        variant="flush"
        className="min-w-70"
        align="end"
        side="bottom"
        sideOffset={8}
      >
        <Command>
          <Command.List>
            <TaskMenuItems task={task} team={team} close={() => setOpen(false)} />
          </Command.List>
        </Command>
      </Popover.Content>
    </Popover>
  );
};
