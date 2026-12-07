import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { toast, type TRecordDraftProps, useOpenRecord } from 'erxes-ui';
import { useDeferredValue, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StatusIcon } from '~/components/icons.tsx';
import { taskRef } from '~/lib/format.ts';
import { useMutationHandlers } from '~/lib/mutations.ts';
import { STATUS_TYPE_COLORS } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { PROJECT_TYPE } from '@/projects/record/projectRecord.ts';
import { TASK_TYPE } from '@/tasks/record/taskRecord.ts';
import { useTeamsById } from '@/tasks/useTasks.ts';
import { type ConnectCandidate, ConnectPanel } from './ConnectPanel.tsx';
import { ConnectTarget, contactField, contactPatch } from './connectRecord.ts';

/** How many records a search offers: the most recently changed. */
const CANDIDATES = 50;

/** The panel's search, deferred so typing stays quick while the list catches up. */
const useSearch = () => {
  const [search, setSearch] = useState('');
  const deferred = useDeferredValue(search.trim());

  return { search, onSearch: setSearch, query: deferred || undefined };
};

/** The list filter that leaves out what is already linked to this contact, before the limit. */
const exclude = (target: ConnectTarget) =>
  contactField(target.contentType) === 'customerId'
    ? { excludeCustomerId: target.contentId }
    : { excludeCompanyId: target.contentId };

/** "Connect task" on a customer or company: tasks to link. */
const TaskConnect = ({ target, onClose }: { target: ConnectTarget; onClose: () => void }) => {
  const { t } = useTranslation('operation');
  const { open } = useOpenRecord();
  const teams = useTeamsById();
  const field = contactField(target.contentType);
  const { query, ...search } = useSearch();

  const found = useQuery({
    ...orpc.tasks.list.queryOptions({
      input: { search: query, limit: CANDIDATES, sort: 'updated', ...exclude(target) },
    }),
    placeholderData: keepPreviousData,
  });

  const link = useMutation(
    orpc.tasks.update.mutationOptions(
      useMutationHandlers([orpc.tasks.key()], () =>
        toast({ title: t('task-connected', 'Task connected') }),
      ),
    ),
  );

  const candidates: ConnectCandidate[] = (found.data?.items ?? []).map((task) => {
    const team = teams.get(task.teamId);

    return {
      id: task.id,
      name: `${taskRef(team?.key, task.number)} ${task.name}`,
      icon: <StatusIcon type={task.statusType} className="size-3.5 flex-none" />,
      detail: team?.name ?? '',
      linkedTo: task[field],
    };
  });

  return (
    <ConnectPanel
      target={target}
      candidates={candidates}
      loading={found.isPending}
      error={found.error}
      {...search}
      onOpen={(id) => open({ contentType: TASK_TYPE, contentId: id })}
      onConnect={(id, onDone) =>
        link.mutate(contactPatch(id, field, target.contentId), { onSuccess: onDone })
      }
      connecting={link.isPending ? link.variables.id : undefined}
      onClose={onClose}
      searchLabel={t('search-tasks', 'Search tasks')}
      empty={t('no-tasks-to-connect', 'No tasks to connect')}
      hint={t(
        'connect-task-hint',
        'Connect a task, or click it to see it first. A task linked elsewhere moves here.',
      )}
    />
  );
};

/** "Connect project" on a customer or company: projects to link. */
const ProjectConnect = ({ target, onClose }: { target: ConnectTarget; onClose: () => void }) => {
  const { t } = useTranslation('operation');
  const { open } = useOpenRecord();
  const teams = useTeamsById();
  const field = contactField(target.contentType);
  const { query, ...search } = useSearch();

  // `createdAt` sorts newest first.
  const found = useQuery({
    ...orpc.projects.list.queryOptions({
      input: { search: query, limit: CANDIDATES, sort: 'createdAt', ...exclude(target) },
    }),
    placeholderData: keepPreviousData,
  });

  const link = useMutation(
    orpc.projects.update.mutationOptions(
      useMutationHandlers([orpc.projects.key()], () =>
        toast({ title: t('project-connected', 'Project connected') }),
      ),
    ),
  );

  const candidates: ConnectCandidate[] = (found.data?.items ?? []).map((project) => ({
    id: project.id,
    name: project.name,
    icon: (
      <StatusIcon
        type={project.status}
        color={STATUS_TYPE_COLORS[project.status]}
        className="size-3.5 flex-none"
      />
    ),
    detail: project.teamIds
      .map((id) => teams.get(id)?.name ?? '')
      .filter(Boolean)
      .join(', '),
    linkedTo: project[field],
  }));

  return (
    <ConnectPanel
      target={target}
      candidates={candidates}
      loading={found.isPending}
      error={found.error}
      {...search}
      onOpen={(id) => open({ contentType: PROJECT_TYPE, contentId: id })}
      onConnect={(id, onDone) =>
        link.mutate(contactPatch(id, field, target.contentId), { onSuccess: onDone })
      }
      connecting={link.isPending ? link.variables.id : undefined}
      onClose={onClose}
      searchLabel={t('search-projects', 'Search projects')}
      empty={t('no-projects-to-connect', 'No projects to connect')}
      hint={t(
        'connect-project-hint',
        'Connect a project, or click it to see it first. A project linked elsewhere moves here.',
      )}
    />
  );
};

/** Opened from somewhere other than a contact's tab: nothing to connect to. */
export const NoTarget = () => {
  const { t } = useTranslation('operation');

  return (
    <p className="p-4 text-sm text-muted-foreground">
      {t('connect-from-contact', 'Open this from a customer or a company.')}
    </p>
  );
};

/** The task Connect panel, as core's draft slot: it saves nothing, so Done goes back. */
export const TaskConnectNew = ({ defaults, onCancel }: TRecordDraftProps) => {
  const target = ConnectTarget.safeParse(defaults);

  return target.success ? <TaskConnect target={target.data} onClose={onCancel} /> : <NoTarget />;
};

export const ProjectConnectNew = ({ defaults, onCancel }: TRecordDraftProps) => {
  const target = ConnectTarget.safeParse(defaults);

  return target.success ? <ProjectConnect target={target.data} onClose={onCancel} /> : <NoTarget />;
};
