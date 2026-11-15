import { IconBriefcase, IconDots, IconTrash } from '@tabler/icons-react';
import { Button, DropdownMenu } from 'erxes-ui';
import { useState } from 'react';
import { paths } from '../layout/paths.ts';
import { taskRef } from '../lib/format.ts';
import type { Task, Team } from '../lib/types.ts';
import { MoveTaskDialog } from './MoveTaskDialog.tsx';
import { useTaskActions } from './useTaskActions.ts';
import type { TaskPanelControls } from './useTaskPanel.ts';

export const TaskMenu = ({
  task,
  team,
  converted,
  panel,
}: {
  task: Task;
  team: Team;
  converted: boolean;
  panel?: TaskPanelControls;
}) => {
  const { t, me, remove, convert, copy, clipboard, duplicate, convertTask, deleteTask } =
    useTaskActions(task, team, panel);

  const [moving, setMoving] = useState(false);

  return (
    <>
      <DropdownMenu>
        <DropdownMenu.Trigger
          render={<Button variant="ghost" size="icon" aria-label={t('more', 'More')} />}
        >
          <IconDots />
        </DropdownMenu.Trigger>
        <DropdownMenu.Content align="end">
          <DropdownMenu.Item
            onClick={() =>
              void clipboard(new URL(paths.task(task.id), window.location.origin).href)
            }
          >
            {t('copy-link', 'Copy link')}
          </DropdownMenu.Item>
          <DropdownMenu.Item onClick={() => void clipboard(taskRef(team.name, task.number))}>
            {t('copy-id', 'Copy ID')}
          </DropdownMenu.Item>
          {me.can('task.create') && (
            <DropdownMenu.Item disabled={copy.isPending} onClick={() => void duplicate()}>
              {t('make-a-copy', 'Make a copy')}
            </DropdownMenu.Item>
          )}
          {me.can('task.update') && (
            <DropdownMenu.Item onClick={() => setMoving(true)}>
              {t('move-to-team', 'Move to team')}
            </DropdownMenu.Item>
          )}
          {!converted && me.can('project.create') && (
            <DropdownMenu.Item disabled={convert.isPending} onClick={() => convertTask()}>
              <IconBriefcase />
              {t('convert-to-project', 'Convert to project')}
            </DropdownMenu.Item>
          )}
          {me.can('task.remove') && (
            <DropdownMenu.Item
              variant="destructive"
              disabled={remove.isPending}
              onClick={() => deleteTask()}
            >
              <IconTrash />
              {t('delete-task', 'Delete task')}
            </DropdownMenu.Item>
          )}
        </DropdownMenu.Content>
      </DropdownMenu>
      {moving && <MoveTaskDialog task={task} open={moving} onOpenChange={setMoving} />}
    </>
  );
};
