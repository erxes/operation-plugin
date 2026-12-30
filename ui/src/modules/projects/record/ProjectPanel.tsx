import { contactQueries } from '@erxes/core-contract/client';
import { IconDots, IconLink, IconTrash } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import {
  Button,
  Command,
  ContactLink,
  Popover,
  Skeleton,
  TextField,
  toast,
  type TRecordSlotProps,
  useConfirm,
  useRecordPanel,
} from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ProjectStatusPicker } from '~/components/projectPickers.tsx';
import { useMe } from '~/lib/me.ts';
import { useMutationHandlers } from '~/lib/mutations.ts';
import type { Project } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { useClipboard } from '~/lib/clipboard.ts';
import { projectPath, useProject, useProjectSave } from './projectRecord.ts';

/** The project's name, renamed in place (click, Enter saves, Escape cancels). */
export const ProjectTitle = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const { project } = useProject(contentId);
  const { save } = useProjectSave(contentId);

  if (!project) return <Skeleton className="h-5 w-40" />;

  if (!me.can('project.update')) return project.name;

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

/** Under the name: the project's status to change, and whom it is for, one click away. */
export const ProjectSubtitle = ({ contentId }: TRecordSlotProps) => {
  const me = useMe();
  const { project } = useProject(contentId);
  const { save } = useProjectSave(contentId);

  if (!project) return null;

  return (
    <>
      <ProjectStatusPicker
        variant="outline"
        className="w-auto"
        disabled={!me.can('project.update')}
        value={project.status}
        onChange={(status) => save({ status })}
      />
      {project.customerId && (
        <ContactLink
          contentType="core:customer"
          contentId={project.customerId}
          contacts={contactQueries}
        />
      )}
      {project.companyId && (
        <ContactLink
          contentType="core:company"
          contentId={project.companyId}
          contacts={contactQueries}
        />
      )}
    </>
  );
};

/** Delete, after a confirm; the project then leaves the panel, or its own page goes to the list. */
const useProjectRemove = (project: Project) => {
  const { t } = useTranslation('operation');
  const panel = useRecordPanel();
  const { confirm } = useConfirm();

  const remove = useMutation(
    orpc.projects.remove.mutationOptions(
      useMutationHandlers([orpc.projects.key()], () => {
        toast({ title: t('project-deleted', 'Project deleted') });
        panel?.dismiss();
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
            aria-label={t('project-actions', 'Project actions')}
            title={t('project-actions', 'Project actions')}
          />
        }
      >
        <IconDots />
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
