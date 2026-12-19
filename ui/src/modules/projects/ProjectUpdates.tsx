import { IconPencil, IconTrash } from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Button, Skeleton, Textarea, toast, useConfirm, useFormat } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MemberLabel } from '~/components/MemberAvatar.tsx';
import { HealthMark } from '~/components/projectIcons.tsx';
import { HealthPicker } from '~/components/projectPickers.tsx';
import { ErrorState } from '~/components/States.tsx';
import { useLive } from '~/lib/live.ts';
import { useMe } from '~/lib/me.ts';
import { type Member, useMembers } from '~/lib/members.ts';
import { useMutationHandlers } from '~/lib/mutations.ts';
import type { Health } from '~/lib/projectStatus.ts';
import type { Project, ProjectUpdate } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';

// The update changes the project's health, so the project's own queries refetch too.
const keys = () => [orpc.projects.key()];

/** A health and a few lines: a new update's, or `update`'s when editing it. */
const UpdateForm = ({
  projectId,
  update,
  initialHealth,
  onClose,
}: {
  projectId: string;
  update?: ProjectUpdate;
  initialHealth: Health;
  onClose?: () => void;
}) => {
  const { t } = useTranslation('operation');
  const [health, setHealth] = useState<Health>(update?.health ?? initialHealth);
  const [body, setBody] = useState(update?.body ?? '');

  const done = () => {
    toast({
      title: update ? t('update-saved', 'Update saved') : t('update-posted', 'Update posted'),
    });
    setBody('');
    onClose?.();
  };

  const post = useMutation(
    orpc.projects.postUpdate.mutationOptions(useMutationHandlers(keys(), done)),
  );

  const edit = useMutation(
    orpc.projects.editUpdate.mutationOptions(useMutationHandlers(keys(), done)),
  );

  const pending = post.isPending || edit.isPending;

  return (
    <form
      aria-label={update ? t('edit-update', 'Edit update') : t('new-update', 'New update')}
      className="flex flex-col gap-2 rounded-lg border p-2"
      onSubmit={(event) => {
        event.preventDefault();

        if (!body.trim()) return;

        if (update) edit.mutate({ id: update.id, health, body: body.trim() });
        else post.mutate({ projectId, health, body: body.trim() });
      }}
    >
      <Textarea
        aria-label={t('update-text', 'What happened')}
        placeholder={t(
          'update-placeholder',
          'How is the project going? What changed, what is next?',
        )}
        rows={3}
        maxLength={20_000}
        value={body}
        onChange={(event) => setBody(event.target.value)}
      />
      <div className="flex items-center gap-2">
        <HealthPicker variant="outline" value={health} onChange={setHealth} />
        <span className="flex-1" />
        {onClose && (
          <Button type="button" variant="ghost" size="sm" onClick={onClose}>
            {t('cancel', 'Cancel')}
          </Button>
        )}
        <Button type="submit" size="sm" disabled={!body.trim() || pending}>
          {update ? t('save', 'Save') : t('post-update', 'Post update')}
        </Button>
      </div>
    </form>
  );
};

const UpdateItem = ({
  update,
  author,
  mine,
}: {
  update: ProjectUpdate;
  author: Member | undefined;
  mine: boolean;
}) => {
  const { t } = useTranslation('operation');
  const format = useFormat();
  const { confirm } = useConfirm();
  const [editing, setEditing] = useState(false);

  const remove = useMutation(
    orpc.projects.removeUpdate.mutationOptions(useMutationHandlers(keys())),
  );

  if (editing) {
    return (
      <li>
        <UpdateForm
          projectId={update.projectId}
          update={update}
          initialHealth={update.health}
          onClose={() => setEditing(false)}
        />
      </li>
    );
  }

  return (
    <li className="flex flex-col gap-2 rounded-lg border p-3">
      <div className="flex items-center gap-2 text-sm">
        <HealthMark health={update.health} label className="font-medium" />
        <span className="text-muted-foreground">·</span>
        <MemberLabel id={update.createdBy} member={author} />
        <span className="flex-1" />
        <time dateTime={update.createdAt.toISOString()} className="text-xs text-muted-foreground">
          {format.dateTime(update.createdAt)}
        </time>
        {mine && (
          <>
            <Button
              variant="ghost"
              size="icon"
              className="size-7"
              aria-label={t('edit-update', 'Edit update')}
              onClick={() => setEditing(true)}
            >
              <IconPencil className="size-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="size-7"
              aria-label={t('delete-update', 'Delete update')}
              onClick={() =>
                void confirm({
                  message: t('delete-update-confirm', 'Delete this update?'),
                }).then(() => remove.mutate({ id: update.id }))
              }
            >
              <IconTrash className="size-4" />
            </Button>
          </>
        )}
      </div>
      <p className="text-sm whitespace-pre-wrap">{update.body}</p>
    </li>
  );
};

/**
 * A project's updates, newest first, with a form to post one: its health becomes the project's,
 * and the lead and members hear of it. Authors change or delete their own.
 */
export const ProjectUpdates = ({ project }: { project: Project }) => {
  const { t } = useTranslation('operation');
  const me = useMe();

  const updates = useQuery(
    orpc.projects.updates.queryOptions({ input: { projectId: project.id } }),
  );

  const authors = useMembers((updates.data ?? []).map((update) => update.createdBy));

  useLive([`project.${project.id}`], [orpc.projects.key()]);

  return (
    <section aria-labelledby="operation-updates" className="flex flex-col gap-3">
      <h2 id="operation-updates" className="text-sm font-semibold">
        {t('updates', 'Updates')}
      </h2>
      {me.can('project.update') && (
        <UpdateForm projectId={project.id} initialHealth={project.health ?? 'onTrack'} />
      )}
      {updates.error && <ErrorState error={updates.error} retry={() => void updates.refetch()} />}
      {updates.isPending && <Skeleton className="h-16 w-full" />}
      {updates.data?.length === 0 && (
        <p className="text-sm text-muted-foreground">
          {t('no-updates', 'No updates yet. Post one to say how the project is going.')}
        </p>
      )}
      {Boolean(updates.data?.length) && (
        <ul className="flex flex-col gap-2">
          {updates.data?.map((update) => (
            <UpdateItem
              key={update.id}
              update={update}
              author={authors.get(update.createdBy ?? '')}
              mine={me.canChange && update.createdBy === me.userId}
            />
          ))}
        </ul>
      )}
    </section>
  );
};
