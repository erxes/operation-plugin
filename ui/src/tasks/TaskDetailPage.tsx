import { IconAlignLeft, IconCheckbox, IconHistory } from '@tabler/icons-react';
import { PageContainer } from 'erxes-ui';
import { useQueryState } from 'nuqs';
import { useTranslation } from 'react-i18next';
import { useLocation, useParams } from 'react-router-dom';
import { PageTitle } from '../components/PageTitle.tsx';
import { RecordMeta } from '../components/RecordMeta.tsx';
import { RecordPageHeader, RecordPageTabs, RecordScroll } from '../components/RecordPage.tsx';
import { ErrorState, Loading } from '../components/States.tsx';
import { TitleInput } from '../components/TitleInput.tsx';
import { Feed } from '../feed/Feed.tsx';
import { paths } from '../layout/paths.ts';
import { useMe } from '../lib/me.ts';
import type { Task, Team } from '../lib/types.ts';
import { TaskDescription } from './TaskDescription.tsx';
import { TaskProperties } from './TaskProperties.tsx';
import { SaveState, TaskActions, useTaskRecord, useTaskSave } from './TaskRecord.tsx';

const DESCRIPTION_TAB = 'description';

/** Back through the team's tasks, or "My tasks" when the task was opened there. */
const TaskBreadcrumb = ({ task, team }: { task: Task; team: Team }) => {
  const { t } = useTranslation('operation');
  const { teamId } = useParams();
  const { pathname } = useLocation();
  const tasks = { label: t('tasks', 'Tasks'), icon: IconCheckbox };
  const current = { label: task.name, to: pathname };

  return (
    <PageTitle
      items={
        teamId
          ? [
              { label: team.name, to: paths.teamTasks(team.id), iconName: team.icon },
              { ...tasks, to: paths.teamTasks(team.id) },
              current,
            ]
          : [{ ...tasks, to: paths.myTasks }, current]
      }
    />
  );
};

/** The task as web shows a record: its fields beside Description and Activity. */
const TaskView = ({ task, team }: { task: Task; team: Team }) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const canEdit = me.can('task.update');
  const [tab, setTab] = useQueryState('tab');
  const { update, save } = useTaskSave(task);

  return (
    <PageContainer>
      <RecordPageHeader
        breadcrumb={<TaskBreadcrumb task={task} team={team} />}
        actions={<TaskActions task={task} team={team} />}
      />
      <RecordPageTabs
        value={tab ?? DESCRIPTION_TAB}
        onValueChange={(next) => void setTab(next === DESCRIPTION_TAB ? null : next)}
        overviewHeader={
          <>
            <TitleInput
              key={task.name}
              value={task.name}
              disabled={!canEdit}
              className="truncate text-sm"
              onSave={(name) => save({ name })}
            />
            <SaveState update={update} />
          </>
        }
        overview={
          <RecordScroll>
            <div className="flex flex-col gap-4 p-3">
              {/* A disabled fieldset turns off every picker inside; the API refuses the change anyway. */}
              <fieldset disabled={!canEdit} className="min-w-0">
                <TaskProperties task={task} team={team} save={save} />
              </fieldset>
              <RecordMeta
                createdBy={task.createdBy}
                createdAt={task.createdAt}
                updatedAt={task.updatedAt}
              />
            </div>
          </RecordScroll>
        }
        tabs={[
          {
            value: DESCRIPTION_TAB,
            label: t('description', 'Description'),
            icon: IconAlignLeft,
            content: (
              <RecordScroll>
                <div className="mx-auto w-full max-w-3xl p-6">
                  <TaskDescription key={task.id} task={task} disabled={!canEdit} />
                </div>
              </RecordScroll>
            ),
          },
          {
            value: 'activity',
            label: t('activity', 'Activity'),
            icon: IconHistory,
            content: (
              <RecordScroll>
                <div className="mx-auto w-full max-w-3xl p-4">
                  <Feed
                    contentType="task"
                    contentId={task.id}
                    teamId={task.teamId}
                    currentUserId={me.userId}
                  />
                </div>
              </RecordScroll>
            ),
          },
        ]}
      />
    </PageContainer>
  );
};

export const TaskDetailPage = () => {
  const { taskId = '' } = useParams();
  const { task, team, error, retry } = useTaskRecord(taskId);

  if (error) {
    return (
      <PageContainer>
        <ErrorState error={error} retry={retry} />
      </PageContainer>
    );
  }

  if (!task || !team) {
    return (
      <PageContainer>
        <Loading />
      </PageContainer>
    );
  }

  return <TaskView task={task} team={team} />;
};
