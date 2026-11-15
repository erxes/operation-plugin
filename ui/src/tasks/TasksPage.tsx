import {
  IconAdjustmentsHorizontal,
  IconChecklist,
  IconLayoutKanban,
  IconPlus,
  IconList,
  IconTable,
} from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import {
  Button,
  Kbd,
  PageContainer,
  PageHeader,
  PageSubHeader,
  Popover,
  Select,
  stored,
  ToggleGroup,
  useScopedHotkeys,
} from 'erxes-ui';
import { useAtom } from 'jotai';
import { type ComponentProps, type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { ErrorState } from '../components/States.tsx';
import { PageTitle } from '../components/PageTitle.tsx';
import { paths } from '../layout/paths.ts';
import { useMe } from '../lib/me.ts';
import type { Status, TaskFilter } from '../lib/types.ts';
import { orpc } from '../orpc.ts';
import { TaskCreateDialog } from './TaskCreateDialog.tsx';
import { NoTasks, TasksBoard } from './TasksBoard.tsx';
import { TasksFilter } from './TasksFilter.tsx';
import { TasksList } from './TasksList.tsx';
import { TasksTable } from './TasksTable.tsx';
import { TASKS_SCOPE, useTasksScope } from './useTaskKeys.ts';
import { totalOf, useTasks } from './useTasks.ts';
import {
  clearedSearch,
  filterOf,
  isFiltered,
  type SetTaskSearch,
  type TaskSearch,
  type TaskSearchKey,
  useTaskSearch,
} from './useTaskSearch.ts';

const VIEWS = ['list', 'board', 'table'] as const;

type View = (typeof VIEWS)[number];

/** List, board or table, kept in this browser. */
const viewState = stored({
  key: 'erxes:operation:tasks-view',
  schema: z.enum(VIEWS),
  initial: 'list',
});

const SORTS = ['status', 'updated', 'created'] as const;

/** The View menu: list or board, and the order. */
const ViewControl = ({
  view,
  setView,
  search,
  set,
}: {
  view: View;
  setView: (view: View) => void;
  search: TaskSearch;
  set: SetTaskSearch;
}) => {
  const { t } = useTranslation('operation');
  const [open, setOpen] = useState(false);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Popover.Trigger render={<Button variant="ghost" />}>
        <IconAdjustmentsHorizontal />
        {t('view', 'View')}
      </Popover.Trigger>
      <Popover.Content align="end" className="w-64">
        <div className="flex flex-col gap-3">
          <ToggleGroup
            aria-label={t('view', 'View')}
            className="grid grid-cols-3"
            value={[view]}
            onValueChange={([next]) => {
              const picked = VIEWS.find((each) => each === next);

              if (!picked) return;

              setView(picked);
              setOpen(false);
            }}
          >
            <ToggleGroup.Item value="list" className="h-11 flex-col">
              <IconList />
              <span className="text-xs">{t('list', 'List')}</span>
            </ToggleGroup.Item>
            <ToggleGroup.Item value="board" className="h-11 flex-col">
              <IconLayoutKanban />
              <span className="text-xs">{t('board', 'Board')}</span>
            </ToggleGroup.Item>
            <ToggleGroup.Item value="table" className="h-11 flex-col">
              <IconTable />
              <span className="text-xs">{t('table', 'Table')}</span>
            </ToggleGroup.Item>
          </ToggleGroup>
          <div className="flex items-center justify-between gap-2 text-sm">
            {t('ordering', 'Ordering')}
            <Select
              value={search.sort ?? 'status'}
              onValueChange={(sort) =>
                set({ sort: SORTS.find((each) => each === sort && each !== 'status') ?? null })
              }
            >
              <Select.Trigger
                className="h-8 w-auto min-w-32"
                aria-label={t('ordering', 'Ordering')}
              >
                <Select.Value />
              </Select.Trigger>
              <Select.Content>
                <Select.Item value="status">{t('sort-status', 'Status')}</Select.Item>
                <Select.Item value="updated">{t('sort-updated', 'Last updated')}</Select.Item>
                <Select.Item value="created">{t('sort-created', 'Newest')}</Select.Item>
              </Select.Content>
            </Select>
          </div>
        </div>
      </Popover.Content>
    </Popover>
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

/** The page's title and its Add task button (`C`). */
const BoardHeader = ({ title, create }: { title: ReactNode; create?: () => void }) => {
  const { t } = useTranslation('operation');

  return (
    <PageHeader>
      <PageHeader.Start>{title}</PageHeader.Start>
      <PageHeader.End>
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
const TaskView = ({ view, ...props }: ComponentProps<typeof TasksList> & { view: View }) => {
  if (view === 'board') return <TasksBoard {...props} />;

  if (view === 'table') return <TasksTable {...props} />;

  return <TasksList {...props} />;
};

/** The address's filters with what the page fixes: its team, project or cycle. */
const useBoardFilter = ({ mine, teamId, projectId, cycleId }: BoardProps) => {
  const me = useMe();
  const [search, set] = useTaskSearch();

  const fixed: TaskSearchKey[] = [
    ...(projectId ? (['project'] as const) : []),
    ...(cycleId ? (['cycle'] as const) : []),
    // "My tasks" are mine as assignee, or as creator when it lists the ones I created.
    ...(mine ? [search.who === 'created' ? ('creator' as const) : ('assignee' as const)] : []),
  ];

  const filter: TaskFilter = {
    ...filterOf(search, me.userId),
    mine: mine && search.who !== 'created' ? true : undefined,
    teamId,
    ...(projectId && { projectId, milestoneId: search.milestone ?? undefined }),
    ...(cycleId && { cycleId, cycle: undefined }),
  };

  return { search, set, fixed, filter };
};

/**
 * Tasks with their filter, as a list grouped by status, a board or a table; embedded in project and
 * cycle pages too. `mine` is the member's own; `teamId`, `projectId` and
 * `cycleId` fix that filter. The filters and order are in the address.
 */
export const TaskBoard = (props: BoardProps) => {
  const { t } = useTranslation('operation');
  const { teamId, projectId, projectTeamIds, cycleId, title } = props;
  const me = useMe();
  const [view, setView] = useAtom(viewState);
  const { search, set, fixed, filter } = useBoardFilter(props);
  const [creating, setCreating] = useState<{ status?: Status } | null>(null);
  const query = useTasks(filter);
  const tasks = query.data?.pages.flatMap((page) => page.items) ?? [];
  const create = me.can('task.create') ? (status?: Status) => setCreating({ status }) : undefined;

  useTasksScope();
  useScopedHotkeys('c', () => create?.(), TASKS_SCOPE, [create], {
    enabled: creating === null && Boolean(create),
  });

  const empty = (
    <NoTasks
      filtered={isFiltered(search, fixed)}
      onClear={() => set(clearedSearch)}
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
      {title && <BoardHeader title={title} create={create && (() => create())} />}
      <div className="flex min-h-0 flex-1 flex-col">
        <PageSubHeader className="items-center">
          <TasksFilter
            search={search}
            set={set}
            hidden={fixed}
            teamId={teamId}
            projectId={projectId}
            total={totalOf(query)}
          />
          <ViewControl view={view} setView={setView} search={search} set={set} />
        </PageSubHeader>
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
      <TaskCreateDialog
        open={creating !== null}
        onOpenChange={(open) => setCreating(open ? (creating ?? {}) : null)}
        teamId={teamId}
        projectId={projectId}
        projectTeamIds={projectTeamIds}
        cycleId={cycleId}
        defaultStatusId={creating?.status?.id}
      />
    </>
  );
};

/** On "My tasks": the ones assigned to me, or the ones I created. */
const WhoToggle = () => {
  const { t } = useTranslation('operation');
  const [search, set] = useTaskSearch();

  return (
    <ToggleGroup
      aria-label={t('my-tasks-scope', 'Which tasks')}
      value={[search.who ?? 'assigned']}
      onValueChange={([who]) =>
        who && set({ who: who === 'created' ? 'created' : null, creator: null, assignee: null })
      }
    >
      <ToggleGroup.Item value="assigned">{t('assigned', 'Assigned')}</ToggleGroup.Item>
      <ToggleGroup.Item value="created">{t('created', 'Created')}</ToggleGroup.Item>
    </ToggleGroup>
  );
};

/** The title: the team, then Tasks; on "My tasks", assigned or created. */
const TasksTitle = ({ teamId }: { teamId?: string }) => {
  const { t } = useTranslation('operation');

  const team = useQuery({
    ...orpc.teams.get.queryOptions({ input: { id: teamId ?? '' } }),
    enabled: Boolean(teamId),
  });

  const tasks = {
    label: t('tasks', 'Tasks'),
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
    >
      {!teamId && <WhoToggle />}
    </PageTitle>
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
