import { IconDots, IconLink, IconTrash } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import {
  Button,
  Command,
  Popover,
  Skeleton,
  TextField,
  toast,
  type TRecordSlotProps,
  useConfirm,
  usePanelExpanded,
} from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { paths } from '../../layout/paths.ts';
import { useMe } from '../../lib/me.ts';
import { useMutationHandlers } from '../../lib/mutations.ts';
import type { Project } from '../../lib/types.ts';
import { orpc } from '../../orpc.ts';
import { useClipboard } from '../../tasks/useTaskActions.ts';
import { projectPath, useProject, useProjectSave } from './projectRecord.ts';

/** The panel header's title: the project's name, renamed in place (click, Enter saves, Escape cancels). */
export const ProjectTitle = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const { project } = useProject(contentId);
  const { save } = useProjectSave(contentId);

  if (!project) return <Skeleton className="h-4 w-32" />;

  if (!me.can('project.update')) return <span className="truncate">{project.name}</span>;

  return (
    <TextField
      scope={`operation-project.${project.id}.name`}
      value={project.name}
      placeholder={t('name', 'Name')}
      variant="title"
      onSave={(next) => {
        if (next.trim() && next.trim() !== project.name) save({ name: next.trim() });
      }}
    />
  );
};

/**
 * Delete, after a confirm. A deleted project's own page goes back to the projects; core's panel
 * has no way for a slot to close it.
 */
const useProjectRemove = (project: Project) => {
  const { t } = useTranslation('operation');
  const navigate = useNavigate();
  const expanded = usePanelExpanded();
  const { confirm } = useConfirm();

  const remove = useMutation(
    orpc.projects.remove.mutationOptions(
      useMutationHandlers([orpc.projects.key()], () => {
        toast({ title: t('project-deleted', 'Project deleted') });

        if (expanded) void navigate(paths.projects);
      }),
    ),
  );

  const deleteProject = () =>
    void confirm({
      message: t(
        'delete-project-confirm',
        'Delete {{name}}? A project with tasks cannot be deleted; move or delete them first.',
        { name: project.name },
      ),
    }).then(
      () => remove.mutate({ id: project.id }),
      () => undefined,
    );

  return { remove, deleteProject };
};

/** The menu's items: copy the link, delete. */
const ProjectMenuItems = ({ project, close }: { project: Project; close: () => void }) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const clipboard = useClipboard();
  const { remove, deleteProject } = useProjectRemove(project);

  const run = (action: () => void) => () => {
    close();
    action();
  };

  return (
    <Command.Group>
      <Command.Item
        onSelect={run(
          () => void clipboard(new URL(projectPath(project.id), window.location.origin).href),
        )}
      >
        <IconLink />
        {t('copy-link', 'Copy link')}
      </Command.Item>
      {me.can('project.remove') && (
        <Command.Item
          variant="destructive"
          disabled={remove.isPending}
          onSelect={run(deleteProject)}
        >
          <IconTrash />
          {t('delete-project', 'Delete project')}
        </Command.Item>
      )}
    </Command.Group>
  );
};

/** The header's menu, drawn as core's contact menu (a command list under the dots). */
export const ProjectActions = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('operation');
  const [open, setOpen] = useState(false);
  const { project } = useProject(contentId);

  if (!project) return null;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        render={
          <Button
            variant="ghost"
            size="icon"
            className="size-7"
            aria-label={t('project-actions', 'Project actions')}
            title={t('project-actions', 'Project actions')}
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
            <ProjectMenuItems project={project} close={() => setOpen(false)} />
          </Command.List>
        </Command>
      </Popover.Content>
    </Popover>
  );
};
