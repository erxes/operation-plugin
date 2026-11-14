import { IconSettings } from '@tabler/icons-react';
import { AppLayout, AppLayoutFooterLink, IconsProvider } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Navigate, Route, Routes, useParams } from 'react-router-dom';
import { CycleDetailPage } from './cycles/CycleDetailPage.tsx';
import { CyclesPage } from './cycles/CyclesPage.tsx';
import { OperationSidebar } from './layout/OperationSidebar.tsx';
import { paths } from './layout/paths.ts';
import { ProjectDetailPage } from './projects/ProjectDetailPage.tsx';
import { ProjectsPage } from './projects/ProjectsPage.tsx';
import { SettingsRoutes } from './settings/SettingsRoutes.tsx';
import { TaskDetailPage } from './tasks/TaskDetailPage.tsx';
import { TasksPage } from './tasks/TasksPage.tsx';
import { TriagePage } from './triages/TriagePage.tsx';

const TeamTasks = () => <TasksPage teamId={useParams().teamId} />;

const TeamProjects = () => <ProjectsPage teamId={useParams().teamId} />;

// The old plugin's addresses, which notifications, mentions and bookmarks still use.
const OldTeamHome = () => <Navigate to={paths.teamTasks(useParams().teamId ?? '')} replace />;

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
          path={paths.settingsTeams}
          name={t('settings', 'Settings')}
          icon={IconSettings}
        />
      }
    >
      <Routes>
        <Route index element={<Navigate to={paths.myTasks} replace />} />
        <Route path="tasks" element={<TasksPage mine />} />
        <Route path="tasks/:taskId" element={<TaskDetailPage />} />
        <Route path="projects" element={<ProjectsPage />} />
        <Route path="projects/:projectId/:tab?" element={<ProjectDetailPage />} />
        <Route path="team/:teamId" element={<OldTeamHome />} />
        <Route path="team/:teamId/tasks" element={<TeamTasks />} />
        <Route path="team/:teamId/tasks/:taskId" element={<TaskDetailPage />} />
        <Route path="team/:teamId/triage/:triageId" element={<OldTriageLink />} />
        <Route path="team/:teamId/triage" element={<TriagePage />} />
        <Route path="team/:teamId/cycles" element={<CyclesPage />} />
        <Route path="team/:teamId/cycles/:cycleId" element={<CycleDetailPage />} />
        <Route path="team/:teamId/projects" element={<TeamProjects />} />
        <Route path="*" element={<Navigate to={paths.myTasks} replace />} />
      </Routes>
    </AppLayout>
  );
};

/**
 * The page module core-ui renders under `/operation/*` (loaded as `operation_ui/operation`).
 * Teams have icons by name, which erxes-ui resolves only inside `IconsProvider`.
 */
export const Operation = () => (
  <IconsProvider>
    <Routes>
      <Route path="settings/*" element={<SettingsRoutes />} />
      <Route path="*" element={<MainRoutes />} />
    </Routes>
  </IconsProvider>
);
