import { IconChecklist, IconPlus, IconTimelineEvent } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import {
  AppBreadcrumb,
  Button,
  DisplayMenu,
  Kbd,
  ListFilter,
  PageContainer,
  PageHeader,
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
import { OrderMenu } from '~/components/OrderMenu.tsx';
import { ErrorState } from '~/components/States.tsx';
import { teamIcon } from '~/components/teamIcon.tsx';
import { paths } from '~/layout/paths.ts';
import { useMe } from '~/lib/me.ts';
import { contactSearchQueries, memberQueries } from '@erxes/core-contract/client';
import type { Status, TaskFilter } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { DiscordLinkBanner } from '@/discord/DiscordLinkBanner.tsx';
import { TASK_TYPE } from './record/taskRecord.ts';
import { NoTasks, TasksBoard } from './TasksBoard.tsx';
import { TasksList } from './TasksList.tsx';
import { TasksTable } from './TasksTable.tsx';
import { TasksTimeline } from './timeline/TasksTimeline.tsx';
import { TasksTransfer } from './TasksTransfer.tsx';
import { type TaskScope, useTaskFields } from './useTaskFields.tsx';
import { TASKS_SCOPE, useTasksScope } from './useTaskKeys.ts';
import { totalOf, useTaskCounts, useTasks } from './useTasks.ts';
import { useTaskSearch } from './useTaskSearch.ts';

/** The list's name for its filter bar and Display menu, kept per browser. */
const LIST = 'operation-tasks';

/** List, board and table, then the timeline: tasks as bars across a calendar. */
const useDisplays = () => {
  const { t } = useTranslation('operation');

  return [
    'list',
    'board',
    'table',
    { key: 'timeline', label: t('timeline', 'Timeline'), icon: IconTimelineEvent },
  ] as const;
};

type Sort = NonNullable<TaskFilter['sort']>;

/**
 * The order and its setter. With none in the address, a table shows the newest first, and a
 * list or board groups by status; picking that default clears the address's key.
 */
const useSort = () => {
  const [view] = useListDisplay(LIST, useDisplays());
  const [search, set] = useTaskSearch();
  const fallback: Sort = view === 'table' ? 'created' : 'status';

  const change = (sort: Sort) => void set({ sort: sort === fallback ? null : sort });

  return [search.sort ?? fallback, change] as const;
};

/** The order, before the Display menu: by status (grouped), last updated or newest. */
const SortMenu = () => {
  const { t } = useTranslation('operation');
  const [sort, setSort] = useSort();

  return (
    <OrderMenu
      value={sort}
      options={[
        { value: 'status', label: t('sort-status', 'Status') },
        { value: 'updated', label: t('sort-updated', 'Last updated') },
        { value: 'created', label: t('sort-created', 'Newest') },
      ]}
      onChange={setSort}
    />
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

/** Sorted by date: one table, loaded a page at a time as it scrolls. */
const TableView = ({ filter, empty }: { filter: TaskFilter; empty: ReactNode }) => {
  const query = useTasks(filter);

  return (
    <TasksTable
      query={query}
      tasks={query.data?.pages.flatMap((page) => page.items) ?? []}
      empty={empty}
    />
  );
};

/** The tasks in the chosen view. */
const TaskView = ({
  view,
  scope,
  ...props
}: ComponentProps<typeof TasksList> & {
  view: TListDisplay | 'timeline';
  scope: ComponentProps<typeof TasksTimeline>;
}) => {
  if (view === 'timeline') return <TasksTimeline {...scope} />;

  if (view === 'board') return <TasksBoard {...props} />;

  if (view === 'table') return <TableView filter={props.filter} empty={props.empty} />;

  return <TasksList {...props} />;
};

/** What the page fixes (its team, project or cycle; "My tasks"), then the bar's filter. */
const useBoardFilter = ({ mine, teamId, projectId, cycleId }: BoardProps) => {
  const [search] = useTaskSearch();
  const [sort] = useSort();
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
    sort,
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
  const displays = useDisplays();
  const [view] = useListDisplay(LIST, displays);
  const { scope, filter, filtered } = useBoardFilter(props);
  const fields = useTaskFields(scope);
  const { openNew } = useOpenRecord();
  const counts = useTaskCounts(filter);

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
      {title && teamId && <DiscordLinkBanner teamId={teamId} />}
      <div className="flex min-h-0 flex-1 flex-col">
        <ViewBar allLabel={t('all-tasks', 'All tasks')} tabs={props.mine ? <WhoTabs /> : undefined}>
          <ListFilter
            id={LIST}
            fields={fields}
            members={memberQueries}
            contacts={contactSearchQueries}
            totalCount={totalOf(counts.data)?.count}
            totalCapped={totalOf(counts.data)?.capped}
          >
            {/* The timeline orders by date. */}
            {view !== 'timeline' && <SortMenu />}
            <DisplayMenu list={LIST} displays={displays} />
            {/* Embedded in a project or cycle page there is no page header with Add task. */}
            {!title && create && (
              <Button size="sm" variant="secondary" onClick={() => create()}>
                <IconPlus />
                {t('add-task', 'Add task')}
              </Button>
            )}
          </ListFilter>
        </ViewBar>
        {/* The timeline doesn't use the counts. */}
        {counts.error && view !== 'timeline' ? (
          <ErrorState error={counts.error} retry={() => void counts.refetch()} />
        ) : (
          <TaskView
            view={view}
            scope={{ filter, teamId, projectId, projectTeamIds, cycleId }}
            counts={counts.data}
            filter={filter}
            teamId={teamId}
            grouped={filter.sort === 'status'}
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
    <AppBreadcrumb
      items={
        teamId
          ? [
              {
                label: team.data?.name ?? '…',
                to: paths.teamTasks(teamId),
                icon: teamIcon(team.data?.icon),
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
