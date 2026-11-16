import { IconChecklist, IconPlus } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import {
  Button,
  DisplayMenu,
  Kbd,
  ListFilter,
  PageContainer,
  PageHeader,
  Select,
  TabButton,
  type TListDisplay,
  useListDisplay,
  useListFilterParams,
  useOpenRecord,
  useScopedHotkeys,
  ViewBar,
} from 'erxes-ui';
import type { ComponentProps, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ErrorState } from '../components/States.tsx';
import { PageTitle } from '../components/PageTitle.tsx';
import { paths } from '../layout/paths.ts';
import { useMe } from '../lib/me.ts';
import { contactSearchQueries, memberQueries } from '@erxes/core-contract/client';
import type { Status, TaskFilter } from '../lib/types.ts';
import { orpc } from '../orpc.ts';
import { TASK_TYPE } from './record/taskRecord.ts';
import { NoTasks, TasksBoard } from './TasksBoard.tsx';
import { TasksList } from './TasksList.tsx';
import { TasksTable } from './TasksTable.tsx';
import { TasksTransfer } from './TasksTransfer.tsx';
import { type TaskScope, useTaskFields } from './useTaskFields.tsx';
import { TASKS_SCOPE, useTasksScope } from './useTaskKeys.ts';
import { totalOf, useTasks } from './useTasks.ts';
import { useTaskSearch } from './useTaskSearch.ts';

/** The list's name for its filter bar and Display menu, kept per browser. */
const LIST = 'operation-tasks';

const DISPLAYS = ['list', 'board', 'table'] as const;

const SORTS = ['status', 'updated', 'created'] as const;

/** The order, before the Display menu: by status (grouped), last updated or newest. */
const SortMenu = () => {
  const { t } = useTranslation('operation');
  const [search, set] = useTaskSearch();

  return (
    <Select
      value={search.sort ?? 'status'}
      onValueChange={(sort) =>
        void set({ sort: SORTS.find((each) => each === sort && each !== 'status') ?? null })
      }
    >
      <Select.Trigger className="h-8 w-auto min-w-32" aria-label={t('ordering', 'Ordering')}>
        <Select.Value />
      </Select.Trigger>
      <Select.Content>
        <Select.Item value="status">{t('sort-status', 'Status')}</Select.Item>
        <Select.Item value="updated">{t('sort-updated', 'Last updated')}</Select.Item>
        <Select.Item value="created">{t('sort-created', 'Newest')}</Select.Item>
      </Select.Content>
    </Select>
  );
};

type BoardProps = {
  mine?: boolean;
  teamId?: string;
  projectId?: string;
  projectTeamIds?: string[];
  cycleId?: string;
  /** The page's title: with one, the board draws the page header and its Add task button. */
  title?: ReactNode;
};

/** The page's title, Import and Export, and its Add task button (`C`). */
const BoardHeader = ({
  title,
  create,
  filter,
}: {
  title: ReactNode;
  create?: () => void;
  filter: TaskFilter;
}) => {
  const { t } = useTranslation('operation');

  return (
    <PageHeader>
      <PageHeader.Start>{title}</PageHeader.Start>
      <PageHeader.End>
        <TasksTransfer filter={filter} teamId={filter.teamId} name={t('tasks', 'Tasks')} />
        {create && (
          <Button onClick={create}>
            <IconPlus />
            {t('add-task', 'Add task')}
            <Kbd>C</Kbd>
          </Button>
        )}
      </PageHeader.End>
    </PageHeader>
  );
};

/** The tasks in the chosen view. */
const TaskView = ({
  view,
  ...props
}: ComponentProps<typeof TasksList> & { view: TListDisplay }) => {
  if (view === 'board') return <TasksBoard {...props} />;

  if (view === 'table') return <TasksTable {...props} />;

  return <TasksList {...props} />;
};

/** What the page fixes (its team, project or cycle; "My tasks"), then the bar's filter. */
const useBoardFilter = ({ mine, teamId, projectId, cycleId }: BoardProps) => {
  const [search] = useTaskSearch();
  const bar = useListFilterParams();

  const scope: TaskScope = {
    teamId,
    projectId,
    cycleId,
    mine: mine ? (search.who ?? 'assigned') : undefined,
  };

  const filter: TaskFilter = {
    ...scope,
    ...(bar.filter && { filter: bar.filter }),
    ...(bar.search && { search: bar.search }),
    sort: search.sort ?? 'status',
  };

  return { scope, filter, filtered: Boolean(bar.filter || bar.search) };
};

/** On "My tasks": the ones assigned to me, or the ones I created. */
const WhoTabs = () => {
  const { t } = useTranslation('operation');
  const [search, set] = useTaskSearch();
  const who = search.who ?? 'assigned';

  return (
    <>
      <TabButton
        type="button"
        active={who === 'assigned'}
        aria-current={who === 'assigned' ? 'page' : undefined}
        onClick={() => void set({ who: null })}
      >
        {t('assigned', 'Assigned')}
      </TabButton>
      <TabButton
        type="button"
        active={who === 'created'}
        aria-current={who === 'created' ? 'page' : undefined}
        onClick={() => void set({ who: 'created' })}
      >
        {t('created', 'Created')}
      </TabButton>
    </>
  );
};

/**
 * Tasks under core's list bar, as a list grouped by status, a board or a table; embedded in
 * project and cycle pages too. `mine` is the member's own; `teamId`, `projectId` and `cycleId`
 * fix the list. The filter, order and "My tasks" tab are in the address.
 */
export const TaskBoard = (props: BoardProps) => {
  const { t } = useTranslation('operation');
  const { teamId, projectId, projectTeamIds, cycleId, title } = props;
  const me = useMe();
  const [view] = useListDisplay(LIST, DISPLAYS);
  const [search] = useTaskSearch();
  const { scope, filter, filtered } = useBoardFilter(props);
  const fields = useTaskFields(scope);
  const { openNew } = useOpenRecord();
  const query = useTasks(filter);
  const tasks = query.data?.pages.flatMap((page) => page.items) ?? [];

  const create = me.can('task.create')
    ? (status?: Status) =>
        openNew(TASK_TYPE, { teamId, projectId, projectTeamIds, cycleId, statusId: status?.id })
    : undefined;

  useTasksScope();
  useScopedHotkeys('c', () => create?.(), TASKS_SCOPE, [create], {
    enabled: Boolean(create),
  });

  const empty = (
    <NoTasks
      filtered={filtered}
      action={
        create && (
          <Button onClick={() => create()}>
            <IconPlus />
            {t('add-task', 'Add task')}
          </Button>
        )
      }
    />
  );

  return (
    <>
      {title && <BoardHeader title={title} create={create && (() => create())} filter={filter} />}
      <div className="flex min-h-0 flex-1 flex-col">
        <ViewBar allLabel={t('all-tasks', 'All tasks')} tabs={props.mine ? <WhoTabs /> : undefined}>
          <ListFilter
            id={LIST}
            fields={fields}
            members={memberQueries}
            contacts={contactSearchQueries}
            totalCount={totalOf(query)?.count}
            totalCapped={totalOf(query)?.capped}
          >
            <SortMenu />
            <DisplayMenu list={LIST} displays={DISPLAYS} />
          </ListFilter>
        </ViewBar>
        {query.error ? (
          <ErrorState error={query.error} retry={() => void query.refetch()} />
        ) : (
          <TaskView
            view={view}
            query={query}
            tasks={tasks}
            teamId={teamId}
            grouped={(search.sort ?? 'status') === 'status'}
            showProject={!projectId}
            empty={empty}
            onCreate={teamId ? create : undefined}
          />
        )}
      </div>
    </>
  );
};

/** The title: the team, then Tasks; without a team, My tasks, as the sidebar names it. */
const TasksTitle = ({ teamId }: { teamId?: string }) => {
  const { t } = useTranslation('operation');

  const team = useQuery({
    ...orpc.teams.get.queryOptions({ input: { id: teamId ?? '' } }),
    enabled: Boolean(teamId),
  });

  const tasks = {
    label: teamId ? t('tasks', 'Tasks') : t('my-tasks', 'My tasks'),
    to: teamId ? paths.teamTasks(teamId) : paths.myTasks,
    icon: IconChecklist,
  };

  return (
    <PageTitle
      items={
        teamId
          ? [
              {
                label: team.data?.name ?? '',
                to: paths.teamTasks(teamId),
                iconName: team.data?.icon,
              },
              tasks,
            ]
          : [tasks]
      }
    />
  );
};

/** "My tasks", or a team's tasks. */
export const TasksPage = ({ mine, teamId }: { mine?: boolean; teamId?: string }) => (
  <PageContainer>
    <TaskBoard
      key={teamId ?? 'mine'}
      mine={mine}
      teamId={teamId}
      title={<TasksTitle teamId={teamId} />}
    />
  </PageContainer>
);
