import {
  IconActivityHeartbeat,
  IconAlignLeft,
  IconBriefcase,
  IconChartLine,
  IconChecklist,
  IconFlag3,
  IconInbox,
  IconLink,
  IconListCheck,
  IconRefresh,
  IconClipboardText,
  IconSubtask,
} from '@tabler/icons-react';
import type { IUIConfig } from 'erxes-ui';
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
  ProjectProgressTab,
  ProjectUpdatesTab,
  ProjectsTab,
  ProjectTasksTab,
  ProjectTitle,
  TaskActions,
  TaskConnectNew,
  TaskDetail,
  TaskNew,
  TaskSubTasksTab,
  TasksTab,
  TaskTitle,
  TriageActions,
  TriageDescriptionTab,
  TriageDetail,
  TriageNew,
  TriageTitle,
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
    'Tasks & triages': 'Даалгавар ба хүсэлт',
    'Task connection': 'Даалгаврын холбоос',
    'Project connection': 'Төслийн холбоос',
    'Connect task': 'Даалгавар холбох',
    'Connect project': 'Төсөл холбох',
  },
  true,
  true,
);

/** On a record's own page the description gets a tab; the narrow panel keeps it in Detail. */
const DESCRIPTION_TAB = {
  value: 'description',
  label: 'Description',
  icon: IconAlignLeft,
  expandedOnly: true,
};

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
      icon: IconClipboardText,
      detailPath: taskPath,
      Title: TaskTitle,
      Actions: TaskActions,
      Detail: TaskDetail,
      New: TaskNew,
      tabs: [
        { value: 'sub-tasks', label: 'Sub-tasks', icon: IconSubtask, component: TaskSubTasksTab },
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
      tabs: [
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
      tabs: [{ ...DESCRIPTION_TAB, component: TriageDescriptionTab }],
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
