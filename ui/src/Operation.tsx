import { IconSettings } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { AppLayout, AppLayoutFooterLink, IconsProvider, RecordPage, Spinner } from 'erxes-ui';
import { Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, Route, Routes, useParams } from 'react-router-dom';
import { Closed } from './components/States.tsx';
import { OperationSidebar } from './layout/OperationSidebar.tsx';
import { paths } from './layout/paths.ts';
import { lazyNamed } from './lib/lazyNamed.ts';
import { useMe } from './lib/me.ts';
import { orpc } from './orpc.ts';
import { registerTranslations } from './i18n/i18n.ts';
import { addOperationStyles } from './pluginStyles.ts';
import { CYCLE_TYPE } from '@/cycles/record/cycleRecord.ts';
import { PROJECT_TYPE } from '@/projects/record/projectRecord.ts';
import { TASK_TYPE } from '@/tasks/record/taskRecord.ts';
import { TRIAGE_TYPE } from '@/triages/record/triageRecord.ts';

addOperationStyles();

registerTranslations();

// Each page is its own chunk, fetched when it first opens.
const TasksPage = lazyNamed(() => import('@/tasks/TasksPage.tsx'), 'TasksPage');
const ProjectsPage = lazyNamed(() => import('@/projects/ProjectsPage.tsx'), 'ProjectsPage');

const InitiativesPage = lazyNamed(
  () => import('@/initiatives/InitiativesPage.tsx'),
  'InitiativesPage',
);

const InitiativePage = lazyNamed(
  () => import('@/initiatives/InitiativePage.tsx'),
  'InitiativePage',
);

const TeamTriage = lazyNamed(() => import('@/triages/TriagePage.tsx'), 'TriagePage');
const CyclesPage = lazyNamed(() => import('@/cycles/CyclesPage.tsx'), 'CyclesPage');
const SettingsRoutes = lazyNamed(() => import('@/settings/SettingsRoutes.tsx'), 'SettingsRoutes');

const TeamTasks = () => <TasksPage teamId={useParams().teamId} />;

const TeamProjects = () => <ProjectsPage teamId={useParams().teamId} />;

// A record's own page, where its panel's expand leads, as core draws a customer's. Closing or
// deleting it goes back to the list it belongs to: its team's when the address names the team.

const TaskPage = () => {
  const { taskId = '', teamId } = useParams();

  return (
    <RecordPage
      contentType={TASK_TYPE}
      contentId={taskId}
      listPath={teamId ? paths.teamTasks(teamId) : paths.myTasks}
    />
  );
};

const ProjectPage = () => (
  <RecordPage
    contentType={PROJECT_TYPE}
    contentId={useParams().projectId ?? ''}
    listPath={paths.projects}
  />
);

/** A cycle; without the team in the address, the cycle names it. */
const CyclePage = () => {
  const { cycleId = '', teamId } = useParams();

  const cycle = useQuery({
    ...orpc.cycles.get.queryOptions({ input: { id: cycleId } }),
    enabled: !teamId,
  });

  const team = teamId ?? cycle.data?.teamId;

  return (
    <RecordPage
      contentType={CYCLE_TYPE}
      contentId={cycleId}
      listPath={team ? paths.teamCycles(team) : paths.myTasks}
    />
  );
};

/**
 * A triage request; the old plugin's `team/:teamId/triage/:triageId`, which notifications still
 * link to, too. Without the team in the address, the request names it.
 */
const TriagePage = () => {
  const { triageId = '', teamId } = useParams();

  const triage = useQuery({
    ...orpc.triages.get.queryOptions({ input: { id: triageId } }),
    enabled: !teamId,
  });

  const team = teamId ?? triage.data?.teamId;

  return (
    <RecordPage
      contentType={TRIAGE_TYPE}
      contentId={triageId}
      listPath={team ? paths.teamTriage(team) : paths.myTasks}
    />
  );
};

// The old plugin's addresses, which notifications, mentions and bookmarks still use.
const OldTeamHome = () => <Navigate to={paths.teamTasks(useParams().teamId ?? '')} replace />;

// A project's `/overview` and `/tasks` tabs, under a team or not, are tabs of its record now.
const OldProjectLink = () => <Navigate to={paths.project(useParams().projectId ?? '')} replace />;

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
          <Route path="initiatives" element={<InitiativesPage />} />
          <Route path="initiatives/:initiativeId" element={<InitiativePage />} />
          <Route path="team/:teamId" element={<OldTeamHome />} />
          <Route path="team/:teamId/tasks" element={<TeamTasks />} />
          <Route path="team/:teamId/tasks/:taskId" element={<TaskPage />} />
          <Route path="triage/:triageId" element={<TriagePage />} />
          <Route path="team/:teamId/triage/:triageId" element={<TriagePage />} />
          <Route path="team/:teamId/triage" element={<TeamTriage />} />
          <Route path="cycles/:cycleId" element={<CyclePage />} />
          <Route path="team/:teamId/cycles" element={<CyclesPage />} />
          <Route path="team/:teamId/cycles/:cycleId" element={<CyclePage />} />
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
