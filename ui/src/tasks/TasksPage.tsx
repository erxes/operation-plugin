import { IconChecklist, IconLayoutKanban, IconList, IconPlus } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Button, PageContainer, PageHeader, ToggleGroup } from 'erxes-ui';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { PageTitle } from '../components/PageTitle.tsx';
import { paths } from '../layout/paths.ts';
import { useMe } from '../lib/me.ts';
import { useStored } from '../lib/stored.ts';
import type { Status, TaskFilter } from '../lib/types.ts';
import { orpc } from '../orpc.ts';
import { TaskCreateDialog } from './TaskCreateDialog.tsx';
import { activeFilters, clearedSearch, TaskFilters } from './TaskFilters.tsx';
import { NoTasks } from './TaskList.tsx';
import { TaskViews, type View } from './TaskViews.tsx';
import { useSelection } from './useSelection.ts';
import { useTaskKeys } from './useTaskKeys.ts';
import { useTasks } from './useTasks.ts';
import { filterOf, type TaskSearchKey, useTaskSearch } from './useTaskSearch.ts';

type BoardProps = {
  mine?: boolean;
  teamId?: string;
  projectId?: string;
  projectTeamIds?: string[];
  cycleId?: string;
};

/** List or board, remembered in this browser for every task list. */
const ViewSwitch = ({ view, onChange }: { view: View; onChange: (view: View) => void }) => {
  const { t } = useTranslation('operation');

  return (
    <ToggleGroup
      variant="outline"
      size="sm"
      aria-label={t('view', 'View')}
      value={[view]}
      onValueChange={([next]) => next && onChange(next === 'board' ? 'board' : 'list')}
    >
      <ToggleGroup.Item value="list" aria-label={t('view-list', 'List')}>
        <IconList />
      </ToggleGroup.Item>
      <ToggleGroup.Item value="board" aria-label={t('view-board', 'Board')}>
        <IconLayoutKanban />
      </ToggleGroup.Item>
    </ToggleGroup>
  );
};

/** The address's filters with what the page fixes: its team, project or cycle. */
const useBoardFilter = (
  mine: boolean | undefined,
  userId: string | undefined,
  page: Pick<BoardProps, 'teamId' | 'projectId' | 'cycleId'>,
) => {
  const [search, set] = useTaskSearch();
  const { teamId, projectId, cycleId } = page;

  const fixed: TaskSearchKey[] = [
    ...(projectId ? (['project'] as const) : []),
    ...(cycleId ? (['cycle'] as const) : []),
  ];

  const filter: TaskFilter = {
    ...filterOf(search, userId),
    // "My tasks" are the ones assigned to me, unless the member asks for the ones they created.
    mine: mine && search.who !== 'created' ? true : undefined,
    teamId,
    ...(projectId && { projectId, milestoneId: search.milestone }),
    ...(cycleId && { cycleId, cycle: undefined }),
  };

  return { search, set, fixed, filter };
};

/**
 * Tasks with filters, embedded in project and cycle pages too. `mine` is the
 * member's own; `teamId`, `projectId` and `cycleId` fix that filter. The
 * filters and sort are in the address.
 */
export const TaskBoard = ({ mine, teamId, projectId, projectTeamIds, cycleId }: BoardProps) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const [view, setView] = useStored('operation.tasks.view', z.enum(['list', 'board']), 'list');

  const { search, set, fixed, filter } = useBoardFilter(mine, me.userId, {
    teamId,
    projectId,
    cycleId,
  });

  const [creating, setCreating] = useState<{ status?: Status } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const query = useTasks(filter);
  const tasks = query.data?.pages.flatMap((page) => page.items) ?? [];
  const selection = useSelection(tasks.map((task) => task.id));
  const canCreate = me.can('task.create');
  const create = canCreate ? (status?: Status) => setCreating({ status }) : undefined;

  useTaskKeys({
    root,
    search: searchRef,
    enabled: creating === null,
    onCreate: create && (() => create()),
    onToggle: (id) => selection.toggle(id, false),
    onClear: selection.clear,
  });

  return (
    <div ref={root} className="flex min-h-0 flex-1 flex-col">
      <TaskFilters
        search={search}
        set={set}
        fixed={fixed}
        teamId={teamId}
        projectId={projectId}
        mine={Boolean(mine)}
        searchRef={searchRef}
        end={<ViewSwitch view={view} onChange={setView} />}
      />
      <TaskViews
        query={query}
        tasks={tasks}
        view={view}
        teamId={teamId}
        grouped={filter.sort === 'status'}
        showProject={!projectId}
        selection={selection}
        onCreate={teamId ? create : undefined}
        empty={
          <NoTasks
            filtered={activeFilters(search, fixed) > 0 || Boolean(search.q)}
            onClear={() => set(clearedSearch)}
            action={
              create && (
                <Button onClick={() => create()}>
                  <IconPlus />
                  {t('new-task', 'New task')}
                </Button>
              )
            }
          />
        }
      />
      <TaskCreateDialog
        open={creating !== null}
        onOpenChange={(open) => setCreating(open ? (creating ?? {}) : null)}
        teamId={teamId}
        projectId={projectId}
        projectTeamIds={projectTeamIds}
        cycleId={cycleId}
        defaultStatusId={creating?.status?.id}
      />
    </div>
  );
};

/** "My tasks", or a team's tasks. */
export const TasksPage = ({ mine, teamId }: { mine?: boolean; teamId?: string }) => {
  const { t } = useTranslation('operation');
  const me = useMe();

  const team = useQuery({
    ...orpc.teams.get.queryOptions({ input: { id: teamId ?? '' } }),
    enabled: Boolean(teamId),
  });

  const [creating, setCreating] = useState(false);

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <PageTitle
            items={[
              {
                label: mine ? t('my-tasks', 'My tasks') : (team.data?.name ?? t('tasks', 'Tasks')),
                to: teamId ? paths.teamTasks(teamId) : paths.myTasks,
                icon: IconChecklist,
              },
            ]}
          />
        </PageHeader.Start>
        <PageHeader.End>
          {me.can('task.create') && (
            <Button onClick={() => setCreating(true)}>
              <IconPlus />
              {t('new-task', 'New task')}
            </Button>
          )}
        </PageHeader.End>
      </PageHeader>
      <TaskBoard key={teamId ?? 'mine'} mine={mine} teamId={teamId} />
      <TaskCreateDialog open={creating} onOpenChange={setCreating} teamId={teamId} />
    </PageContainer>
  );
};
