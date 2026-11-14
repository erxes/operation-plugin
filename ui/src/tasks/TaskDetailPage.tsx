import { IconBriefcase, IconChecklist, IconDots, IconTrash } from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  Breadcrumb,
  Button,
  buttonVariants,
  DropdownMenu,
  Editor,
  PageContainer,
  PageHeader,
  Separator,
  useConfirm,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { DetailLayout } from '../components/DetailLayout.tsx';
import { RecordMeta } from '../components/RecordMeta.tsx';
import { ErrorState, Loading } from '../components/States.tsx';
import { TitleInput } from '../components/TitleInput.tsx';
import { Feed } from '../feed/Feed.tsx';
import { paths } from '../layout/paths.ts';
import { taskRef } from '../lib/format.ts';
import { useLive } from '../lib/live.ts';
import { useMe } from '../lib/me.ts';
import { useMutationHandlers } from '../lib/mutations.ts';
import type { Task, TaskChanges, Team } from '../lib/types.ts';
import { useDebounced } from '../lib/useDebounced.ts';
import { orpc } from '../orpc.ts';
import { TaskProperties } from './TaskProperties.tsx';

/** Convert to a project or delete, behind the ⋯ button. */
const TaskMenu = ({ task, team, converted }: { task: Task; team: Team; converted: boolean }) => {
  const { t } = useTranslation('operation');
  const navigate = useNavigate();
  const { confirm } = useConfirm();
  const me = useMe();

  const remove = useMutation(
    orpc.tasks.remove.mutationOptions(
      useMutationHandlers([orpc.tasks.key()], () => void navigate(paths.teamTasks(task.teamId))),
    ),
  );

  const convert = useMutation(
    orpc.projects.create.mutationOptions(useMutationHandlers([orpc.projects.key()])),
  );

  return (
    <DropdownMenu>
      <DropdownMenu.Trigger
        render={<Button variant="ghost" size="icon" aria-label={t('more', 'More')} />}
      >
        <IconDots />
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="end">
        {!converted && me.can('project.create') && (
          <DropdownMenu.Item
            onClick={() =>
              convert.mutate(
                {
                  name: task.name,
                  description: task.description,
                  teamIds: [task.teamId],
                  priority: task.priority,
                  leadId: task.assigneeId,
                  convertedFromId: task.id,
                },
                { onSuccess: (project) => void navigate(paths.project(project.id)) },
              )
            }
          >
            <IconBriefcase />
            {t('convert-to-project', 'Convert to project')}
          </DropdownMenu.Item>
        )}
        {me.can('task.remove') && (
          <DropdownMenu.Item
            variant="destructive"
            onClick={() =>
              void confirm({
                message: t(
                  'delete-task-confirm',
                  'Delete {{ref}}? Its notes and history go with it.',
                  { ref: taskRef(team.name, task.number) },
                ),
              }).then(() => remove.mutate({ id: task.id }))
            }
          >
            <IconTrash />
            {t('delete-task', 'Delete task')}
          </DropdownMenu.Item>
        )}
      </DropdownMenu.Content>
    </DropdownMenu>
  );
};

/** Breadcrumb, the project the task became, and the menu. */
const TaskHeader = ({ task, team }: { task: Task; team: Team }) => {
  const { t } = useTranslation('operation');

  const converted = useQuery(
    orpc.projects.convertedFrom.queryOptions({ input: { taskId: task.id } }),
  );

  return (
    <PageHeader>
      <PageHeader.Start>
        <Breadcrumb>
          <Breadcrumb.List>
            <Breadcrumb.Item>
              <Link
                to={paths.teamTasks(task.teamId)}
                className={buttonVariants({ variant: 'ghost' })}
              >
                <IconChecklist />
                {team.name}
              </Link>
            </Breadcrumb.Item>
            <Breadcrumb.Separator />
            <Breadcrumb.Page>
              <span className="tabular-nums">{taskRef(team.name, task.number)}</span>
            </Breadcrumb.Page>
          </Breadcrumb.List>
        </Breadcrumb>
      </PageHeader.Start>
      <PageHeader.End>
        {converted.data && (
          <Link
            to={paths.project(converted.data.id)}
            className={buttonVariants({ variant: 'outline' })}
          >
            <IconBriefcase />
            {t('open-project', 'Open project')}
          </Link>
        )}
        <TaskMenu task={task} team={team} converted={Boolean(converted.data)} />
      </PageHeader.End>
    </PageHeader>
  );
};

const TaskView = ({ task, team }: { task: Task; team: Team }) => {
  const me = useMe();
  const canEdit = me.can('task.update');
  const keys = [orpc.tasks.key(), orpc.activities.key(), orpc.projects.key(), orpc.cycles.key()];
  const update = useMutation(orpc.tasks.update.mutationOptions(useMutationHandlers(keys)));
  const save = (changes: TaskChanges) => update.mutate({ id: task.id, ...changes });
  const saveDescription = useDebounced((description: string) => save({ description }));

  return (
    <PageContainer>
      <TaskHeader task={task} team={team} />
      <DetailLayout
        aside={
          // A disabled fieldset turns off every picker inside; the API refuses the change anyway.
          <div className="flex flex-col gap-4 p-4">
            <fieldset disabled={!canEdit} className="min-w-0">
              <TaskProperties task={task} team={team} save={save} />
            </fieldset>
            <RecordMeta
              createdBy={task.createdBy}
              createdAt={task.createdAt}
              updatedAt={task.updatedAt}
            />
          </div>
        }
        head={
          <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-6">
            <TitleInput
              key={task.name}
              value={task.name}
              disabled={!canEdit}
              className="text-xl"
              onSave={(name) => save({ name })}
            />
            <div className="text-sm">
              <Editor
                key={task.id}
                initialContent={task.description ?? undefined}
                onChange={saveDescription}
                readonly={!canEdit}
                scope={`operation-task-${task.id}`}
                className="h-auto min-h-28"
              />
            </div>
          </div>
        }
        main={
          <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 pb-6">
            <Separator />
            <Feed
              contentType="task"
              contentId={task.id}
              teamId={task.teamId}
              currentUserId={me.userId}
            />
          </div>
        }
      />
    </PageContainer>
  );
};

export const TaskDetailPage = () => {
  const { taskId = '' } = useParams();
  const task = useQuery(orpc.tasks.get.queryOptions({ input: { id: taskId } }));

  const team = useQuery({
    ...orpc.teams.get.queryOptions({ input: { id: task.data?.teamId ?? '' } }),
    enabled: Boolean(task.data),
  });

  useLive(
    [`task.${taskId}`],
    [orpc.tasks.get.key({ input: { id: taskId } }), orpc.activities.key()],
  );

  const error = task.error ?? team.error;

  if (error) {
    return (
      <PageContainer>
        <ErrorState error={error} retry={() => void task.refetch()} />
      </PageContainer>
    );
  }

  if (!task.data || !team.data) {
    return (
      <PageContainer>
        <Loading />
      </PageContainer>
    );
  }

  return <TaskView task={task.data} team={team.data} />;
};
