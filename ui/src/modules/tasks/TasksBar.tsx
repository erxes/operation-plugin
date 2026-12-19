import { contactSearchQueries, memberQueries } from '@erxes/core-contract/client';
import { IconPlus, IconTimelineEvent } from '@tabler/icons-react';
import { Button, DisplayMenu, ListFilter, type TListFilterField, ViewBar } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { WhoTabs, ArchivedToggle } from './TaskScopeButtons.tsx';
import { TaskViewMenu } from './TaskViewMenu.tsx';
import { type TaskCounts, totalOf } from './useTasks.ts';
import type { Display } from './useTaskView.ts';

/** The list's name for its filter bar and Display menu, kept per browser. */
export const LIST = 'operation-tasks';

/** Core keeps the members' saved views of the tasks list under this type. */
const RECORD_TYPE = 'operation:task';

/** List, board and table, then the timeline: tasks as bars across a calendar. */
export const useDisplays = () => {
  const { t } = useTranslation('operation');

  return [
    'list',
    'board',
    'table',
    { key: 'timeline', label: t('timeline', 'Timeline'), icon: IconTimelineEvent },
  ] as const;
};

/**
 * The list's one bar: saved views ("My tasks" tabs instead), the filter, the view options,
 * Archived, Display, and Add task where no page header has it.
 */
export const TasksBar = ({
  mine,
  view,
  displays,
  fields,
  counts,
  create,
}: {
  mine?: boolean;
  view: Display;
  displays: ReturnType<typeof useDisplays>;
  fields: TListFilterField[];
  counts: TaskCounts;
  create?: () => void;
}) => {
  const { t } = useTranslation('operation');
  const total = totalOf(counts);

  return (
    <ViewBar
      allLabel={t('all-tasks', 'All tasks')}
      recordType={RECORD_TYPE}
      tabs={mine ? <WhoTabs /> : undefined}
    >
      <ListFilter
        id={LIST}
        recordType={RECORD_TYPE}
        fields={fields}
        members={memberQueries}
        contacts={contactSearchQueries}
        totalCount={total?.count}
        totalCapped={total?.capped}
      >
        {/* The timeline orders by date. */}
        {view !== 'timeline' && <TaskViewMenu display={view} />}
        <ArchivedToggle />
        <DisplayMenu list={LIST} displays={displays} />
        {create && (
          <Button size="sm" variant="secondary" onClick={() => create()}>
            <IconPlus />
            {t('add-task', 'Add task')}
          </Button>
        )}
      </ListFilter>
    </ViewBar>
  );
};
