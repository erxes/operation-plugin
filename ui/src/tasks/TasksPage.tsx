import { IconChecklist, IconPlus } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Button, PageContainer, PageHeader } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TaskFilter } from '../lib/types.ts';
import { orpc } from '../orpc.ts';
import { TaskCreateDialog } from './TaskCreateDialog.tsx';
import { isFiltered, TaskFilters } from './TaskFilters.tsx';
import { NoTasks, TaskList } from './TaskList.tsx';

/**
 * Tasks with filters, embedded in project and cycle pages too. `mine` is the
 * member's own; `teamId`, `projectId` and `cycleId` fix that filter.
 */
export const TaskBoard = ({
  mine,
  teamId,
  projectId,
  projectTeamIds,
  cycleId,
}: {
  mine?: boolean;
  teamId?: string;
  projectId?: string;
  projectTeamIds?: string[];
  cycleId?: string;
}) => {
  const { t } = useTranslation('operation');

  const fixed: (keyof TaskFilter)[] = [
    // "My tasks" are the ones assigned to me; picking another assignee would contradict it.
    ...(mine ? (['assigneeId'] as const) : []),
    ...(teamId ? (['teamId'] as const) : []),
    ...(projectId ? (['projectId'] as const) : []),
    ...(cycleId ? (['cycleId'] as const) : []),
  ];

  const [filter, setFilter] = useState<TaskFilter>({ sort: 'status' });
  const [creating, setCreating] = useState(false);
  const fullFilter: TaskFilter = { ...filter, mine, teamId, projectId, cycleId };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <TaskFilters filter={fullFilter} onChange={setFilter} fixed={fixed} />
      <TaskList
        filter={fullFilter}
        empty={
          <NoTasks
            filtered={isFiltered(fullFilter, fixed)}
            action={
              <Button onClick={() => setCreating(true)}>
                <IconPlus />
                {t('new-task', 'New task')}
              </Button>
            }
          />
        }
      />
      <TaskCreateDialog
        open={creating}
        onOpenChange={setCreating}
        teamId={teamId}
        projectId={projectId}
        projectTeamIds={projectTeamIds}
        cycleId={cycleId}
      />
    </div>
  );
};

/** "My tasks", or a team's tasks. */
export const TasksPage = ({ mine, teamId }: { mine?: boolean; teamId?: string }) => {
  const { t } = useTranslation('operation');

  const team = useQuery({
    ...orpc.teams.get.queryOptions({ input: { id: teamId ?? '' } }),
    enabled: Boolean(teamId),
  });

  const [creating, setCreating] = useState(false);

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <IconChecklist />
          <h1 className="truncate text-sm font-semibold">
            {mine ? t('my-tasks', 'My tasks') : (team.data?.name ?? t('tasks', 'Tasks'))}
          </h1>
        </PageHeader.Start>
        <PageHeader.End>
          <Button onClick={() => setCreating(true)}>
            <IconPlus />
            {t('new-task', 'New task')}
          </Button>
        </PageHeader.End>
      </PageHeader>
      <TaskBoard key={teamId ?? 'mine'} mine={mine} teamId={teamId} />
      <TaskCreateDialog open={creating} onOpenChange={setCreating} teamId={teamId} />
    </PageContainer>
  );
};
