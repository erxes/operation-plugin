import { lazyNamed } from './lib/lazyNamed.ts';

// The slots and tabs of the records core's side panel opens. Each loads when a record or tab
// first shows it: web loads `./config` for every page. The Mongolian text comes with the first
// of them, so `./config` stays small.
const withText =
  <T>(load: () => Promise<T>) =>
  async () => {
    const [module, text] = await Promise.all([load(), import('./i18n/i18n.ts')]);

    text.registerTranslations();

    return module;
  };

export const TaskTitle = lazyNamed(
  withText(() => import('@/tasks/record/TaskPanel.tsx')),
  'TaskTitle',
);

export const TaskSubtitle = lazyNamed(
  withText(() => import('@/tasks/record/TaskPanel.tsx')),
  'TaskSubtitle',
);

export const TaskSummary = lazyNamed(
  withText(() => import('@/tasks/record/TaskPanel.tsx')),
  'TaskSummary',
);

export const TaskActions = lazyNamed(
  withText(() => import('@/tasks/record/TaskPanel.tsx')),
  'TaskActions',
);

export const TaskDetail = lazyNamed(
  withText(() => import('@/tasks/record/TaskDetail.tsx')),
  'TaskDetail',
);

export const TaskNew = lazyNamed(
  withText(() => import('@/tasks/record/TaskNew.tsx')),
  'TaskNew',
);

export const TaskOverviewTab = lazyNamed(
  withText(() => import('@/tasks/record/TaskTabs.tsx')),
  'TaskOverviewTab',
);

export const TaskTimeTab = lazyNamed(
  withText(() => import('@/time/TaskTimeTab.tsx')),
  'TaskTimeTab',
);

export const TaskSubTasksTab = lazyNamed(
  withText(() => import('@/tasks/record/TaskTabs.tsx')),
  'TaskSubTasksTab',
);

export const TasksTab = lazyNamed(
  withText(() => import('@/contacts/RelationTabs.tsx')),
  'TasksTab',
);

export const ProjectsTab = lazyNamed(
  withText(() => import('@/contacts/RelationTabs.tsx')),
  'ProjectsTab',
);

export const ProjectTitle = lazyNamed(
  withText(() => import('@/projects/record/ProjectPanel.tsx')),
  'ProjectTitle',
);

export const ProjectSubtitle = lazyNamed(
  withText(() => import('@/projects/record/ProjectPanel.tsx')),
  'ProjectSubtitle',
);

export const ProjectActions = lazyNamed(
  withText(() => import('@/projects/record/ProjectPanel.tsx')),
  'ProjectActions',
);

export const ProjectDetail = lazyNamed(
  withText(() => import('@/projects/record/ProjectDetail.tsx')),
  'ProjectDetail',
);

export const ProjectNew = lazyNamed(
  withText(() => import('@/projects/record/ProjectNew.tsx')),
  'ProjectNew',
);

export const ProjectOverviewTab = lazyNamed(
  withText(() => import('@/projects/record/ProjectOverview.tsx')),
  'ProjectOverviewTab',
);

export const ProjectTasksTab = lazyNamed(
  withText(() => import('@/projects/record/ProjectTabs.tsx')),
  'ProjectTasksTab',
);

export const ProjectMilestonesTab = lazyNamed(
  withText(() => import('@/projects/record/ProjectTabs.tsx')),
  'ProjectMilestonesTab',
);

export const ProjectUpdatesTab = lazyNamed(
  withText(() => import('@/projects/record/ProjectTabs.tsx')),
  'ProjectUpdatesTab',
);

export const ProjectProgressTab = lazyNamed(
  withText(() => import('@/projects/record/ProjectTabs.tsx')),
  'ProjectProgressTab',
);

export const CycleTitle = lazyNamed(
  withText(() => import('@/cycles/record/CyclePanel.tsx')),
  'CycleTitle',
);

export const CycleSubtitle = lazyNamed(
  withText(() => import('@/cycles/record/CyclePanel.tsx')),
  'CycleSubtitle',
);

export const CycleActions = lazyNamed(
  withText(() => import('@/cycles/record/CyclePanel.tsx')),
  'CycleActions',
);

export const CycleDetail = lazyNamed(
  withText(() => import('@/cycles/record/CycleDetail.tsx')),
  'CycleDetail',
);

export const CycleNew = lazyNamed(
  withText(() => import('@/cycles/record/CycleNew.tsx')),
  'CycleNew',
);

export const CycleTasksTab = lazyNamed(
  withText(() => import('@/cycles/record/CycleTabs.tsx')),
  'CycleTasksTab',
);

export const CycleReportTab = lazyNamed(
  withText(() => import('@/cycles/record/CycleTabs.tsx')),
  'CycleReportTab',
);

export const RequestNew = lazyNamed(
  withText(() => import('@/triages/record/RequestNew.tsx')),
  'RequestNew',
);

export const RequestDetail = lazyNamed(
  withText(() => import('@/triages/record/RequestDetail.tsx')),
  'RequestDetail',
);

export const TaskConnectNew = lazyNamed(
  withText(() => import('@/contacts/connect/ConnectNew.tsx')),
  'TaskConnectNew',
);

export const ProjectConnectNew = lazyNamed(
  withText(() => import('@/contacts/connect/ConnectNew.tsx')),
  'ProjectConnectNew',
);

export const ConnectTitle = lazyNamed(
  withText(() => import('@/contacts/connect/ConnectSlots.tsx')),
  'ConnectTitle',
);

export const ConnectDetail = lazyNamed(
  withText(() => import('@/contacts/connect/ConnectSlots.tsx')),
  'ConnectDetail',
);

// Core's Reports app and the corner of every page.
export const TimesheetReport = lazyNamed(
  withText(() => import('@/time/TimesheetPage.tsx')),
  'TimesheetPage',
);

export const InsightsReport = lazyNamed(
  withText(() => import('@/insights/InsightsPage.tsx')),
  'InsightsPage',
);

export const RunningTimer = lazyNamed(
  withText(() => import('@/time/RunningTimer.tsx')),
  'RunningTimer',
);
