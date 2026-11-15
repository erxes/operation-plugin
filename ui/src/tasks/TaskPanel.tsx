import { IconArrowsDiagonal, IconHistory, IconListDetails, IconX } from '@tabler/icons-react';
import { Button, buttonVariants, PageHeader, Tabs } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { RecordMeta } from '../components/RecordMeta.tsx';
import {
  type RecordTab,
  RecordScroll,
  RecordTabBar,
  RecordTabPanels,
} from '../components/RecordPage.tsx';
import { ErrorState, Loading } from '../components/States.tsx';
import { TitleInput } from '../components/TitleInput.tsx';
import { Feed } from '../feed/Feed.tsx';
import { paths } from '../layout/paths.ts';
import { useMe } from '../lib/me.ts';
import type { Task, TaskChanges, Team } from '../lib/types.ts';
import { TaskDescription } from './TaskDescription.tsx';
import { TaskProperties } from './TaskProperties.tsx';
import { SaveState, TaskActions, useTaskRecord, useTaskSave } from './TaskRecord.tsx';
import type { TaskPanelControls } from './useTaskPanel.ts';

const DETAILS_TAB = 'details';

const CloseButton = ({ onClose }: { onClose: () => void }) => {
  const { t } = useTranslation('operation');

  return (
    <Button variant="ghost" size="icon" aria-label={t('close', 'Close')} onClick={onClose}>
      <IconX />
    </Button>
  );
};

/** Details (the fields, then the description) and Activity. */
const usePanelTabs = (
  task: Task,
  team: Team,
  canEdit: boolean,
  save: (changes: TaskChanges) => void,
): RecordTab[] => {
  const { t } = useTranslation('operation');
  const me = useMe();

  return [
    {
      value: DETAILS_TAB,
      label: t('details', 'Details'),
      icon: IconListDetails,
      content: (
        <RecordScroll>
          <div className="flex flex-col gap-4 p-3">
            {/* A disabled fieldset turns off every picker inside; the API refuses the change anyway. */}
            <fieldset disabled={!canEdit} className="min-w-0">
              <TaskProperties task={task} team={team} save={save} />
            </fieldset>
            <div className="border-t pt-3">
              <TaskDescription key={task.id} task={task} disabled={!canEdit} />
            </div>
            <RecordMeta
              createdBy={task.createdBy}
              createdAt={task.createdAt}
              updatedAt={task.updatedAt}
            />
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
          <div className="p-3">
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
  ];
};

const TaskPanelView = ({
  task,
  team,
  panel,
}: {
  task: Task;
  team: Team;
  panel: TaskPanelControls;
}) => {
  const { t } = useTranslation('operation');
  const canEdit = useMe().can('task.update');
  const [tab, setTab] = useState(DETAILS_TAB);
  const { update, save } = useTaskSave(task);
  const tabs = usePanelTabs(task, team, canEdit, save);

  return (
    <>
      <PageHeader>
        <PageHeader.Start className="min-w-0 flex-1">
          <TitleInput
            key={task.name}
            value={task.name}
            disabled={!canEdit}
            className="truncate text-sm font-medium"
            onSave={(name) => save({ name })}
          />
          <SaveState update={update} />
        </PageHeader.Start>
        <PageHeader.End>
          <TaskActions task={task} team={team} panel={panel}>
            <Link
              to={paths.task(task.id)}
              aria-label={t('open-as-page', 'Open as page')}
              className={buttonVariants({ variant: 'ghost', size: 'icon' })}
            >
              <IconArrowsDiagonal />
            </Link>
            <CloseButton onClose={panel.close} />
          </TaskActions>
        </PageHeader.End>
      </PageHeader>
      <Tabs
        value={tab}
        onValueChange={(next: unknown) => typeof next === 'string' && setTab(next)}
        className="flex min-h-0 min-w-0 flex-1 flex-col"
      >
        <RecordTabBar tabs={tabs} />
        <RecordTabPanels tabs={tabs} />
      </Tabs>
    </>
  );
};

/** A task beside the page, as old erxes showed one beside its list. 25rem, as web's panel. */
export const TaskPanel = ({ taskId, panel }: { taskId: string; panel: TaskPanelControls }) => {
  const { t } = useTranslation('operation');
  const { task, team, error, retry } = useTaskRecord(taskId);
  const cssVariables: Record<`--${string}`, string> = { '--panel-width': '25rem' };

  return (
    <aside
      aria-label={t('task', 'Task')}
      style={cssVariables}
      className="flex min-h-0 w-(--panel-width) shrink-0 flex-col border-l bg-background"
    >
      {error ? (
        <>
          <div className="flex justify-end p-1">
            <CloseButton onClose={panel.close} />
          </div>
          <ErrorState error={error} retry={retry} />
        </>
      ) : task && team ? (
        <TaskPanelView task={task} team={team} panel={panel} />
      ) : (
        <Loading />
      )}
    </aside>
  );
};
