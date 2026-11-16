import {
  IconBriefcase,
  IconChartLine,
  IconChecklist,
  IconFlag3,
  IconSquareCheck,
} from '@tabler/icons-react';
import type { IUIConfig } from 'erxes-ui';
import { lazyNamed } from './lib/lazyNamed.ts';
import { PLUGIN } from './orpc.ts';
import {
  PROJECT_TIMELINE,
  PROJECT_TYPE,
  projectContacts,
  projectPath,
} from './projects/record/projectRecord.ts';
import { TASK_TIMELINE, TASK_TYPE, taskContacts, taskPath } from './tasks/record/taskRecord.ts';

// Each loads when a record or tab first shows it: web loads `./config` for every page.
const TaskTitle = lazyNamed(() => import('./tasks/record/TaskPanel.tsx'), 'TaskTitle');
const TaskActions = lazyNamed(() => import('./tasks/record/TaskPanel.tsx'), 'TaskActions');
const TaskDetail = lazyNamed(() => import('./tasks/record/TaskDetail.tsx'), 'TaskDetail');
const TaskNew = lazyNamed(() => import('./tasks/record/TaskNew.tsx'), 'TaskNew');
const TasksTab = lazyNamed(() => import('./contacts/RelationTabs.tsx'), 'TasksTab');
const ProjectsTab = lazyNamed(() => import('./contacts/RelationTabs.tsx'), 'ProjectsTab');
const ProjectTitle = lazyNamed(() => import('./projects/record/ProjectPanel.tsx'), 'ProjectTitle');

const ProjectActions = lazyNamed(
  () => import('./projects/record/ProjectPanel.tsx'),
  'ProjectActions',
);

const ProjectDetail = lazyNamed(
  () => import('./projects/record/ProjectDetail.tsx'),
  'ProjectDetail',
);

const ProjectNew = lazyNamed(() => import('./projects/record/ProjectNew.tsx'), 'ProjectNew');

const ProjectTasksTab = lazyNamed(
  () => import('./projects/record/ProjectTabs.tsx'),
  'ProjectTasksTab',
);

const ProjectMilestonesTab = lazyNamed(
  () => import('./projects/record/ProjectTabs.tsx'),
  'ProjectMilestonesTab',
);

const ProjectProgressTab = lazyNamed(
  () => import('./projects/record/ProjectTabs.tsx'),
  'ProjectProgressTab',
);

/**
 * What web reads from `./config`: the app tab, the page module under `/operation/*`, the records
 * core's side panel opens, and the tabs Operation adds to customers and companies.
 */
export const CONFIG: IUIConfig = {
  name: PLUGIN,
  path: PLUGIN,
  icon: IconChecklist,
  modules: [{ name: PLUGIN, path: PLUGIN, icon: IconChecklist }],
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
        { value: 'tasks', label: 'Tasks', icon: IconChecklist, component: ProjectTasksTab },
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
    },
  ],
  relationTabs: [
    { name: 'operation-tasks', title: 'Tasks', icon: IconChecklist, component: TasksTab },
    { name: 'operation-projects', title: 'Projects', icon: IconBriefcase, component: ProjectsTab },
  ],
};
