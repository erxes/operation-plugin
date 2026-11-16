import {
  IconChartLine,
  IconChecklist,
  IconInbox,
  IconListCheck,
  IconRefresh,
  IconSquareCheck,
} from '@tabler/icons-react';
import type { IUIConfig } from 'erxes-ui';
import { CYCLE_TIMELINE, CYCLE_TYPE, cyclePath } from './cycles/record/cycleRecord.ts';
import { lazyNamed } from './lib/lazyNamed.ts';
import { PLUGIN } from './orpc.ts';
import { TASK_TIMELINE, TASK_TYPE, taskContacts, taskPath } from './tasks/record/taskRecord.ts';
import {
  TRIAGE_TIMELINE,
  TRIAGE_TYPE,
  triageContacts,
  triagePath,
} from './triages/record/triageRecord.ts';

// Each loads when a record or tab first shows it: web loads `./config` for every page.
const TaskTitle = lazyNamed(() => import('./tasks/record/TaskPanel.tsx'), 'TaskTitle');
const TaskActions = lazyNamed(() => import('./tasks/record/TaskPanel.tsx'), 'TaskActions');
const TaskDetail = lazyNamed(() => import('./tasks/record/TaskDetail.tsx'), 'TaskDetail');
const TaskNew = lazyNamed(() => import('./tasks/record/TaskNew.tsx'), 'TaskNew');
const TasksTab = lazyNamed(() => import('./contacts/RelationTabs.tsx'), 'TasksTab');
const CycleTitle = lazyNamed(() => import('./cycles/record/CyclePanel.tsx'), 'CycleTitle');
const CycleActions = lazyNamed(() => import('./cycles/record/CyclePanel.tsx'), 'CycleActions');
const CycleDetail = lazyNamed(() => import('./cycles/record/CycleDetail.tsx'), 'CycleDetail');
const CycleNew = lazyNamed(() => import('./cycles/record/CycleNew.tsx'), 'CycleNew');
const CycleTasksTab = lazyNamed(() => import('./cycles/record/CycleTabs.tsx'), 'CycleTasksTab');
const CycleReportTab = lazyNamed(() => import('./cycles/record/CycleTabs.tsx'), 'CycleReportTab');
const TriageTitle = lazyNamed(() => import('./triages/record/TriagePanel.tsx'), 'TriageTitle');
const TriageActions = lazyNamed(() => import('./triages/record/TriagePanel.tsx'), 'TriageActions');
const TriageDetail = lazyNamed(() => import('./triages/record/TriageDetail.tsx'), 'TriageDetail');
const TriageNew = lazyNamed(() => import('./triages/record/TriageNew.tsx'), 'TriageNew');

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
  ],
  relationTabs: [
    { name: 'operation-tasks', title: 'Tasks', icon: IconChecklist, component: TasksTab },
  ],
};
