import {
  IconActivityHeartbeat,
  IconAlignLeft,
  IconLayoutList,
  IconBriefcase,
  IconChartLine,
  IconChecklist,
  IconFlag3,
  IconInbox,
  IconLink,
  IconListCheck,
  IconRefresh,
  IconClipboardText,
  IconChartBar,
  IconClock,
  IconSubtask,
} from '@tabler/icons-react';
import type { IUIConfig, TPanelRecordType, TRecordTab } from 'erxes-ui';
import { getI18n } from 'react-i18next';
import { CYCLE_TIMELINE, CYCLE_TYPE, cyclePath } from '@/cycles/record/cycleRecord.ts';
import { PROJECT_CONNECT_TYPE, TASK_CONNECT_TYPE } from '@/contacts/connect/connectRecord.ts';
import { paths } from './layout/paths.ts';
import { PLUGIN } from './orpc.ts';
import {
  ConnectDetail,
  ConnectTitle,
  CycleActions,
  CycleDetail,
  CycleNew,
  CycleReportTab,
  CycleTasksTab,
  CycleTitle,
  ProjectActions,
  ProjectConnectNew,
  ProjectDescriptionTab,
  ProjectDetail,
  ProjectMilestonesTab,
  ProjectNew,
  ProjectOverviewTab,
  ProjectProgressTab,
  ProjectUpdatesTab,
  ProjectsTab,
  ProjectTasksTab,
  ProjectTitle,
  TaskActions,
  TaskConnectNew,
  TaskDescriptionTab,
  TaskDetail,
  TaskNew,
  TaskOverviewTab,
  TaskSubTasksTab,
  TaskTimeTab,
  TasksTab,
  TimesheetReport,
  InsightsReport,
  RunningTimer,
  TaskTitle,
  RequestDetail,
  RequestNew,
} from './recordSlots.ts';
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
import { REQUEST_TYPE } from '@/triages/record/triageRecord.ts';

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
    'Sub-tasks': 'Дэд даалгаврууд',
    Projects: 'Төслүүд',
    Milestones: 'Үе шатууд',
    Progress: 'Явц',
    Updates: 'Явцын мэдээ',
    Initiatives: 'Санаачилгууд',
    Report: 'Тайлан',
    Teams: 'Багууд',
    Tags: 'Шошго',
    General: 'Ерөнхий',
    Description: 'Тайлбар',
    Overview: 'Тойм',
    Time: 'Цаг',
    Timesheet: 'Цагийн хуудас',
    Insights: 'Тойм үзүүлэлт',
    'Tasks & requests': 'Даалгавар ба хүсэлт',
    'New request': 'Шинэ хүсэлт',
    'Task connection': 'Даалгаврын холбоос',
    'Project connection': 'Төслийн холбоос',
    'Connect task': 'Даалгавар холбох',
    'Connect project': 'Төсөл холбох',
  },
  true,
  true,
);

/**
 * A record type as core's postgre branch reads it: its own page opens on `pageTab`, and a tab
 * with `panelOnly` stays off that page. The installed erxes-ui's types predate both; a core
 * without them opens the page on Activity and shows every tab.
 */
type RecordType = Omit<TPanelRecordType, 'tabs'> & {
  pageTab?: string;
  tabs?: (TRecordTab & { panelOnly?: boolean })[];
};

/**
 * On a record's own page Overview comes first: its description with room to write and what it
 * holds, as an issue's or project's page reads in Linear. The panel has a tab for each.
 */
const OVERVIEW_TAB = {
  value: 'overview',
  label: 'Overview',
  icon: IconLayoutList,
  expandedOnly: true,
};

/**
 * In the panel the description has its own tab. It shares Overview's value: core puts the
 * `pageTab` right after Detail, never in More, and expanding from it opens Overview, which has it.
 */
const DESCRIPTION_TAB = {
  value: OVERVIEW_TAB.value,
  label: 'Description',
  icon: IconAlignLeft,
  panelOnly: true,
};

/** Core's customers and companies, where the relation tabs show. */
const CONTACT_HOSTS = ['core:customer', 'core:company'];

/** The records core's side panel opens, and their pages. */
const recordTypes: RecordType[] = [
  {
    contentType: TASK_TYPE,
    title: 'Task',
    icon: IconClipboardText,
    detailPath: taskPath,
    Title: TaskTitle,
    Actions: TaskActions,
    Detail: TaskDetail,
    New: TaskNew,
    pageTab: OVERVIEW_TAB.value,
    tabs: [
      { ...OVERVIEW_TAB, component: TaskOverviewTab },
      { ...DESCRIPTION_TAB, component: TaskDescriptionTab },
      {
        value: 'sub-tasks',
        label: 'Sub-tasks',
        icon: IconSubtask,
        panelOnly: true,
        component: TaskSubTasksTab,
      },
      { value: 'time', label: 'Time', icon: IconClock, component: TaskTimeTab },
    ],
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
    pageTab: OVERVIEW_TAB.value,
    tabs: [
      { ...OVERVIEW_TAB, component: ProjectOverviewTab },
      { ...DESCRIPTION_TAB, component: ProjectDescriptionTab },
      {
        value: 'updates',
        label: 'Updates',
        icon: IconActivityHeartbeat,
        component: ProjectUpdatesTab,
      },
      { value: 'tasks', label: 'Tasks', icon: IconListCheck, component: ProjectTasksTab },
      {
        value: 'milestones',
        label: 'Milestones',
        icon: IconFlag3,
        panelOnly: true,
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
  // Actions, not records: a contact's tab opens them to link existing tasks and projects, and
  // "New request" sends a request, which then opens as its task.
  {
    contentType: REQUEST_TYPE,
    title: 'Request',
    newTitle: 'New request',
    icon: IconInbox,
    detailPath: taskPath,
    Title: ConnectTitle,
    Detail: RequestDetail,
    New: RequestNew,
  },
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
];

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
  recordTypes,
  // A running timer stays in sight on every page, so it is not left running by mistake.
  floatingWidget: RunningTimer,
  reports: [
    {
      name: 'timesheet',
      title: 'Timesheet',
      icon: IconClock,
      permission: 'operation.task.view',
      component: TimesheetReport,
    },
    {
      name: 'insights',
      title: 'Insights',
      icon: IconChartBar,
      permission: 'operation.task.view',
      component: InsightsReport,
    },
  ],
  // Tasks and projects keep one customer and one company, so the tabs list them there only.
  relationTabs: [
    {
      name: 'operation-tasks',
      title: 'Tasks & requests',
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
