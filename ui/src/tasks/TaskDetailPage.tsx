import { IconBriefcase, IconChecklist } from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Breadcrumb, buttonVariants, PageContainer, PageHeader, Separator } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router-dom';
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
import { orpc } from '../orpc.ts';
import { TaskMenu } from './TaskMenu.tsx';
import { TaskDescription } from './TaskDescription.tsx';
import { TaskProperties } from './TaskProperties.tsx';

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
  const { t } = useTranslation('operation');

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
            <output className="block h-5 text-xs text-muted-foreground" aria-live="polite">
              {update.isPending
                ? t('saving', 'Saving…')
                : update.isSuccess
                  ? t('saved', 'Saved')
                  : update.isError
                    ? t('save-failed', 'Could not save')
                    : ''}
            </output>
            <TaskDescription key={task.id} task={task} disabled={!canEdit} />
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
