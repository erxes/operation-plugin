import {
  IconBriefcase,
  IconChartLine,
  IconChecklist,
  IconFlag3,
  IconInbox,
  IconLink,
  IconListCheck,
  IconRefresh,
  IconSquareCheck,
} from '@tabler/icons-react';
import type { IUIConfig } from 'erxes-ui';
import { getI18n } from 'react-i18next';
import { CYCLE_TIMELINE, CYCLE_TYPE, cyclePath } from '@/cycles/record/cycleRecord.ts';
import { PROJECT_CONNECT_TYPE, TASK_CONNECT_TYPE } from '@/contacts/connect/connectRecord.ts';
import { paths } from './layout/paths.ts';
import { lazyNamed } from './lib/lazyNamed.ts';
import { PLUGIN } from './orpc.ts';
import { SETTINGS_PAGES } from '@/settings/settingsPages.ts';
import {
  PROJECT_TIMELINE,
  PROJECT_TYPE,
  projectContacts,
  projectPath,
  projectDataFields,
} from '@/projects/record/projectRecord.ts';
import {
  TASK_TIMELINE,
  TASK_TYPE,
  taskContacts,
  taskPath,
  taskDataFields,
} from '@/tasks/record/taskRecord.ts';
import {
  TRIAGE_TIMELINE,
  TRIAGE_TYPE,
  triageContacts,
  triagePath,
} from '@/triages/record/triageRecord.ts';

// The config's words, which core shows in the member's language: the English is the key.
getI18n().addResourceBundle(
  'mn',
  PLUGIN,
  {
    Operation: 'Үйл ажиллагаа',
    Task: 'Даалгавар',
    Project: 'Төсөл',
    Cycle: 'Мөчлөг',
    Request: 'Хүсэлт',
    Tasks: 'Даалгаврууд',
    Projects: 'Төслүүд',
    Milestones: 'Үе шатууд',
    Progress: 'Явц',
    Report: 'Тайлан',
    Teams: 'Багууд',
    Tags: 'Шошго',
    General: 'Ерөнхий',
    'Tasks & triages': 'Даалгавар ба хүсэлт',
    'Task connection': 'Даалгаврын холбоос',
    'Project connection': 'Төслийн холбоос',
    'Connect task': 'Даалгавар холбох',
    'Connect project': 'Төсөл холбох',
  },
  true,
  true,
);

// Each loads when a record or tab first shows it: web loads `./config` for every page.
// The Mongolian text comes with the first of them, so `./config` stays small.
const withText =
  <T,>(load: () => Promise<T>) =>
  async () => {
    const [module, text] = await Promise.all([load(), import('./i18n/i18n.ts')]);

    text.registerTranslations();

    return module;
  };

const TaskTitle = lazyNamed(
  withText(() => import('@/tasks/record/TaskPanel.tsx')),
  'TaskTitle',
);

const TaskActions = lazyNamed(
  withText(() => import('@/tasks/record/TaskPanel.tsx')),
  'TaskActions',
);

const TaskDetail = lazyNamed(
  withText(() => import('@/tasks/record/TaskDetail.tsx')),
  'TaskDetail',
);

const TaskNew = lazyNamed(
  withText(() => import('@/tasks/record/TaskNew.tsx')),
  'TaskNew',
);

const TasksTab = lazyNamed(
  withText(() => import('@/contacts/RelationTabs.tsx')),
  'TasksTab',
);

const ProjectsTab = lazyNamed(
  withText(() => import('@/contacts/RelationTabs.tsx')),
  'ProjectsTab',
);

const ProjectTitle = lazyNamed(
  withText(() => import('@/projects/record/ProjectPanel.tsx')),
  'ProjectTitle',
);

const ProjectActions = lazyNamed(
  withText(() => import('@/projects/record/ProjectPanel.tsx')),
  'ProjectActions',
);

const ProjectDetail = lazyNamed(
  withText(() => import('@/projects/record/ProjectDetail.tsx')),
  'ProjectDetail',
);

const ProjectNew = lazyNamed(
  withText(() => import('@/projects/record/ProjectNew.tsx')),
  'ProjectNew',
);

const ProjectTasksTab = lazyNamed(
  withText(() => import('@/projects/record/ProjectTabs.tsx')),
  'ProjectTasksTab',
);

const ProjectMilestonesTab = lazyNamed(
  withText(() => import('@/projects/record/ProjectTabs.tsx')),
  'ProjectMilestonesTab',
);

const ProjectProgressTab = lazyNamed(
  withText(() => import('@/projects/record/ProjectTabs.tsx')),
  'ProjectProgressTab',
);

const CycleTitle = lazyNamed(
  withText(() => import('@/cycles/record/CyclePanel.tsx')),
  'CycleTitle',
);

const CycleActions = lazyNamed(
  withText(() => import('@/cycles/record/CyclePanel.tsx')),
  'CycleActions',
);

const CycleDetail = lazyNamed(
  withText(() => import('@/cycles/record/CycleDetail.tsx')),
  'CycleDetail',
);

const CycleNew = lazyNamed(
  withText(() => import('@/cycles/record/CycleNew.tsx')),
  'CycleNew',
);

const CycleTasksTab = lazyNamed(
  withText(() => import('@/cycles/record/CycleTabs.tsx')),
  'CycleTasksTab',
);

const CycleReportTab = lazyNamed(
  withText(() => import('@/cycles/record/CycleTabs.tsx')),
  'CycleReportTab',
);

const TriageTitle = lazyNamed(
  withText(() => import('@/triages/record/TriagePanel.tsx')),
  'TriageTitle',
);

const TriageActions = lazyNamed(
  withText(() => import('@/triages/record/TriagePanel.tsx')),
  'TriageActions',
);

const TriageDetail = lazyNamed(
  withText(() => import('@/triages/record/TriageDetail.tsx')),
  'TriageDetail',
);

const TriageNew = lazyNamed(
  withText(() => import('@/triages/record/TriageNew.tsx')),
  'TriageNew',
);

const TaskConnectNew = lazyNamed(
  withText(() => import('@/contacts/connect/ConnectNew.tsx')),
  'TaskConnectNew',
);

const ProjectConnectNew = lazyNamed(
  withText(() => import('@/contacts/connect/ConnectNew.tsx')),
  'ProjectConnectNew',
);

const ConnectTitle = lazyNamed(
  withText(() => import('@/contacts/connect/ConnectSlots.tsx')),
  'ConnectTitle',
);

const ConnectDetail = lazyNamed(
  withText(() => import('@/contacts/connect/ConnectSlots.tsx')),
  'ConnectDetail',
);

/** Core's customers and companies, where the relation tabs show. */
const CONTACT_HOSTS = ['core:customer', 'core:company'];

/**
 * What web reads from `./config`: the app tab, the page module under `/operation/*`, the records
 * core's side panel opens, and the tabs Operation adds to customers and companies.
 */
export const CONFIG: IUIConfig = {
  name: PLUGIN,
  path: PLUGIN,
  icon: IconChecklist,
  modules: [{ name: PLUGIN, path: PLUGIN, icon: IconChecklist }],
  // Core links these from its settings sidebar, under Operation; they open in the plugin.
  settings: SETTINGS_PAGES.map(({ path, label, icon }) => ({ path, label, icon })),
  recordTypes: [
    {
      contentType: TASK_TYPE,
      title: 'Task',
      icon: IconSquareCheck,
      detailPath: taskPath,
      Title: TaskTitle,
      Actions: TaskActions,
      Detail: TaskDetail,
      New: TaskNew,
      contacts: taskContacts,
      activity: TASK_TIMELINE,
      dataFields: taskDataFields,
    },
    {
      contentType: PROJECT_TYPE,
      title: 'Project',
      icon: IconBriefcase,
      detailPath: projectPath,
      Title: ProjectTitle,
      Actions: ProjectActions,
      Detail: ProjectDetail,
      New: ProjectNew,
      tabs: [
        { value: 'tasks', label: 'Tasks', icon: IconListCheck, component: ProjectTasksTab },
        {
          value: 'milestones',
          label: 'Milestones',
          icon: IconFlag3,
          component: ProjectMilestonesTab,
        },
        {
          value: 'progress',
          label: 'Progress',
          icon: IconChartLine,
          component: ProjectProgressTab,
        },
      ],
      contacts: projectContacts,
      activity: PROJECT_TIMELINE,
      dataFields: projectDataFields,
    },
    {
      contentType: CYCLE_TYPE,
      title: 'Cycle',
      icon: IconRefresh,
      detailPath: cyclePath,
      Title: CycleTitle,
      Actions: CycleActions,
      Detail: CycleDetail,
      New: CycleNew,
      tabs: [
        { value: 'tasks', label: 'Tasks', icon: IconListCheck, component: CycleTasksTab },
        { value: 'report', label: 'Report', icon: IconChartLine, component: CycleReportTab },
      ],
      activity: CYCLE_TIMELINE,
    },
    {
      contentType: TRIAGE_TYPE,
      title: 'Request',
      icon: IconInbox,
      detailPath: triagePath,
      Title: TriageTitle,
      Actions: TriageActions,
      Detail: TriageDetail,
      New: TriageNew,
      contacts: triageContacts,
      activity: TRIAGE_TIMELINE,
    },
    // Actions, not records: a contact's tab opens them to link existing tasks and projects.
    {
      contentType: TASK_CONNECT_TYPE,
      title: 'Task connection',
      newTitle: 'Connect task',
      icon: IconLink,
      detailPath: () => paths.myTasks,
      Title: ConnectTitle,
      Detail: ConnectDetail,
      New: TaskConnectNew,
    },
    {
      contentType: PROJECT_CONNECT_TYPE,
      title: 'Project connection',
      newTitle: 'Connect project',
      icon: IconLink,
      detailPath: () => paths.projects,
      Title: ConnectTitle,
      Detail: ConnectDetail,
      New: ProjectConnectNew,
    },
  ],
  // Tasks and projects keep one customer and one company, so the tabs list them there only.
  relationTabs: [
    {
      name: 'operation-tasks',
      title: 'Tasks & triages',
      icon: IconChecklist,
      hosts: CONTACT_HOSTS,
      component: TasksTab,
    },
    {
      name: 'operation-projects',
      title: 'Projects',
      icon: IconBriefcase,
      hosts: CONTACT_HOSTS,
      component: ProjectsTab,
    },
  ],
};
