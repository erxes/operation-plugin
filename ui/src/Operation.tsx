import { IconSettings } from '@tabler/icons-react';
import { AppLayout, AppLayoutFooterLink, IconsProvider, RecordPage, Spinner } from 'erxes-ui';
import { Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, Route, Routes, useParams } from 'react-router-dom';
import { Closed } from './components/States.tsx';
import { OperationSidebar } from './layout/OperationSidebar.tsx';
import { paths } from './layout/paths.ts';
import { lazyNamed } from './lib/lazyNamed.ts';
import { useMe } from './lib/me.ts';
import { addOperationStyles } from './pluginStyles.ts';
import { PROJECT_TYPE } from './projects/record/projectRecord.ts';
import { TASK_TYPE } from './tasks/record/taskRecord.ts';

addOperationStyles();

// Each page is its own chunk, fetched when it first opens.
const TasksPage = lazyNamed(() => import('./tasks/TasksPage.tsx'), 'TasksPage');
const ProjectsPage = lazyNamed(() => import('./projects/ProjectsPage.tsx'), 'ProjectsPage');
const TriagePage = lazyNamed(() => import('./triages/TriagePage.tsx'), 'TriagePage');
const CyclesPage = lazyNamed(() => import('./cycles/CyclesPage.tsx'), 'CyclesPage');
const CycleDetailPage = lazyNamed(() => import('./cycles/CycleDetailPage.tsx'), 'CycleDetailPage');
const SettingsRoutes = lazyNamed(() => import('./settings/SettingsRoutes.tsx'), 'SettingsRoutes');

const TeamTasks = () => <TasksPage teamId={useParams().teamId} />;

const TeamProjects = () => <ProjectsPage teamId={useParams().teamId} />;

/** A task on its own page, as core draws a customer's: where its panel's expand leads. */
const TaskPage = () => <RecordPage contentType={TASK_TYPE} contentId={useParams().taskId ?? ''} />;

/** A project on its own page, where its panel's expand leads. */
const ProjectPage = () => (
  <RecordPage contentType={PROJECT_TYPE} contentId={useParams().projectId ?? ''} />
);

// The old plugin's addresses, which notifications, mentions and bookmarks still use.
const OldTeamHome = () => <Navigate to={paths.teamTasks(useParams().teamId ?? '')} replace />;

// A project's `/overview` and `/tasks` tabs, under a team or not, are tabs of its record now.
const OldProjectLink = () => <Navigate to={paths.project(useParams().projectId ?? '')} replace />;

const OldTriageLink = () => {
  const { teamId = '', triageId = '' } = useParams();

  return (
    <Navigate
      to={`${paths.teamTriage(teamId)}?${new URLSearchParams({ triage: triageId }).toString()}`}
      replace
    />
  );
};

const MainRoutes = () => {
  const { t } = useTranslation('operation');

  return (
    <AppLayout
      id="operation"
      title={t('operation', 'Operation')}
      sidebar={<OperationSidebar />}
      footer={
        <AppLayoutFooterLink
          to={paths.settingsTeams}
          name={t('settings', 'Settings')}
          icon={IconSettings}
        />
      }
    >
      {/* Inside the layout, so the sidebar stays while a page's chunk loads. */}
      <Suspense fallback={<Spinner />}>
        <Routes>
          <Route index element={<Navigate to={paths.myTasks} replace />} />
          <Route path="tasks" element={<TasksPage mine />} />
          <Route path="tasks/:taskId" element={<TaskPage />} />
          <Route path="projects" element={<ProjectsPage />} />
          <Route path="projects/:projectId" element={<ProjectPage />} />
          <Route path="projects/:projectId/:tab" element={<OldProjectLink />} />
          <Route path="team/:teamId" element={<OldTeamHome />} />
          <Route path="team/:teamId/tasks" element={<TeamTasks />} />
          <Route path="team/:teamId/tasks/:taskId" element={<TaskPage />} />
          <Route path="team/:teamId/triage/:triageId" element={<OldTriageLink />} />
          <Route path="team/:teamId/triage" element={<TriagePage />} />
          <Route path="team/:teamId/cycles" element={<CyclesPage />} />
          <Route path="team/:teamId/cycles/:cycleId" element={<CycleDetailPage />} />
          <Route path="team/:teamId/projects" element={<TeamProjects />} />
          <Route path="team/:teamId/projects/:projectId/:tab?" element={<OldProjectLink />} />
          <Route path="*" element={<Navigate to={paths.myTasks} replace />} />
        </Routes>
      </Suspense>
    </AppLayout>
  );
};

/**
 * The page module core-ui renders under `/operation/*` (loaded as `operation_ui/operation`).
 * Teams have icons by name, which erxes-ui resolves only inside `IconsProvider`. A member with
 * no Operation role sees that instead of pages that would all be refused.
 */
export const Operation = () => {
  // Without a role every page would be refused: say so once instead.
  if (useMe().noRole) return <Closed />;

  return (
    <IconsProvider>
      <Suspense fallback={<Spinner />}>
        <Routes>
          <Route path="settings/*" element={<SettingsRoutes />} />
          <Route path="*" element={<MainRoutes />} />
        </Routes>
      </Suspense>
    </IconsProvider>
  );
};
