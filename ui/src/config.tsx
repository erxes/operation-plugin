import { IconChecklist, IconSquareCheck } from '@tabler/icons-react';
import type { IUIConfig } from 'erxes-ui';
import { lazyNamed } from './lib/lazyNamed.ts';
import { PLUGIN } from './orpc.ts';
import { TASK_TIMELINE, TASK_TYPE, taskContacts, taskPath } from './tasks/record/taskRecord.ts';

// Each loads when a record or tab first shows it: web loads `./config` for every page.
const TaskTitle = lazyNamed(() => import('./tasks/record/TaskPanel.tsx'), 'TaskTitle');
const TaskActions = lazyNamed(() => import('./tasks/record/TaskPanel.tsx'), 'TaskActions');
const TaskDetail = lazyNamed(() => import('./tasks/record/TaskDetail.tsx'), 'TaskDetail');
const TaskNew = lazyNamed(() => import('./tasks/record/TaskNew.tsx'), 'TaskNew');
const TasksTab = lazyNamed(() => import('./contacts/RelationTabs.tsx'), 'TasksTab');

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
  ],
  relationTabs: [
    { name: 'operation-tasks', title: 'Tasks', icon: IconChecklist, component: TasksTab },
  ],
};
