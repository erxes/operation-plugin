import { IconBriefcase, IconChecklist, IconDots, IconTrash } from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  Breadcrumb,
  Button,
  DropdownMenu,
  Editor,
  Input,
  PageContainer,
  PageHeader,
  Separator,
  useConfirm,
} from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  CyclePicker,
  DateField,
  EstimatePicker,
  MemberPicker,
  MilestonePicker,
  PriorityPicker,
  ProjectPicker,
  StatusPicker,
  TagsPicker,
} from '../components/pickers.tsx';
import { Picker } from '../components/Picker.tsx';
import { DetailLayout } from '../components/DetailLayout.tsx';
import { PropertyRow } from '../components/PropertyRow.tsx';
import { ErrorState, Loading } from '../components/States.tsx';
import { Feed } from '../feed/Feed.tsx';
import { paths } from '../layout/paths.ts';
import { taskRef } from '../lib/format.ts';
import { useLive } from '../lib/live.ts';
import { useMe } from '../lib/me.ts';
import { useMutationHandlers } from '../lib/mutations.ts';
import { ESTIMATE_TYPES, type Task, type TaskChanges, type Team } from '../lib/types.ts';
import { useDebounced } from '../lib/useDebounced.ts';
import { orpc } from '../orpc.ts';

const TaskName = ({
  task,
  disabled,
  onSave,
}: {
  task: Task;
  disabled: boolean;
  onSave: (name: string) => void;
}) => {
  const { t } = useTranslation('operation');
  const [name, setName] = useState(task.name);

  return (
    <Input
      aria-label={t('name', 'Name')}
      className="h-auto border-none px-0 text-xl font-semibold shadow-none focus-visible:ring-0"
      value={name}
      readOnly={disabled}
      maxLength={500}
      onChange={(event) => setName(event.target.value)}
      onBlur={() => {
        const next = name.trim();

        if (!next) setName(task.name);
        else if (next !== task.name) onSave(next);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur();
      }}
    />
  );
};

const Properties = ({
  task,
  team,
  save,
}: {
  task: Task;
  team: Team;
  save: (changes: TaskChanges) => void;
}) => {
  const { t } = useTranslation('operation');
  const teams = useQuery(orpc.teams.list.queryOptions({ input: { mine: true } }));

  return (
    <div className="flex flex-col gap-1.5">
      <PropertyRow label={t('status', 'Status')}>
        <StatusPicker
          variant="ghost"
          className="w-full"
          teamId={task.teamId}
          value={task.statusId}
          onChange={(statusId) => save({ statusId })}
        />
      </PropertyRow>
      <PropertyRow label={t('priority', 'Priority')}>
        <PriorityPicker
          variant="ghost"
          className="w-full"
          value={task.priority}
          onChange={(priority) => save({ priority: priority ?? 0 })}
        />
      </PropertyRow>
      <PropertyRow label={t('assignee', 'Assignee')}>
        <MemberPicker
          variant="ghost"
          className="w-full"
          teamIds={[task.teamId]}
          value={task.assigneeId}
          onChange={(assigneeId) => save({ assigneeId })}
        />
      </PropertyRow>
      <PropertyRow label={t('team', 'Team')}>
        <Picker
          options={(teams.data ?? []).map((option) => ({ value: option.id, label: option.name }))}
          value={task.teamId}
          label={t('team', 'Team')}
          variant="ghost"
          className="w-full"
          display={<span className="truncate">{team.name}</span>}
          onChange={(teamId) => teamId && teamId !== task.teamId && save({ teamId })}
        />
      </PropertyRow>
      <PropertyRow label={t('project', 'Project')}>
        <ProjectPicker
          variant="ghost"
          className="w-full"
          teamId={task.teamId}
          value={task.projectId}
          onChange={(projectId) => save({ projectId })}
        />
      </PropertyRow>
      {task.projectId && (
        <PropertyRow label={t('milestone', 'Milestone')}>
          <MilestonePicker
            variant="ghost"
            className="w-full"
            projectId={task.projectId}
            value={task.milestoneId}
            onChange={(milestoneId) => save({ milestoneId })}
          />
        </PropertyRow>
      )}
      {team.cycleEnabled && (
        <PropertyRow label={t('cycle', 'Cycle')}>
          <CyclePicker
            variant="ghost"
            className="w-full"
            teamId={task.teamId}
            taskId={task.id}
            value={task.cycleId}
            onChange={(cycleId) => save({ cycleId })}
          />
        </PropertyRow>
      )}
      {team.estimateType !== ESTIMATE_TYPES.notInUse && (
        <PropertyRow label={t('estimate', 'Estimate')}>
          <EstimatePicker
            variant="ghost"
            className="w-full"
            team={team}
            value={task.estimatePoint}
            onChange={(estimatePoint) => save({ estimatePoint })}
          />
        </PropertyRow>
      )}
      <PropertyRow label={t('start-date', 'Start date')}>
        <DateField
          value={task.startDate ? new Date(task.startDate) : null}
          onChange={(startDate) => save({ startDate })}
          placeholder={t('set-date', 'Set date')}
        />
      </PropertyRow>
      <PropertyRow label={t('due-date', 'Due date')}>
        <DateField
          value={task.targetDate ? new Date(task.targetDate) : null}
          onChange={(targetDate) => save({ targetDate })}
          placeholder={t('set-date', 'Set date')}
        />
      </PropertyRow>
      <PropertyRow label={t('tags', 'Tags')}>
        <TagsPicker
          variant="ghost"
          className="w-full"
          values={task.tagIds}
          onChange={(tagIds) => save({ tagIds })}
        />
      </PropertyRow>
    </div>
  );
};

const TaskView = ({ task, team }: { task: Task; team: Team }) => {
  const { t } = useTranslation('operation');
  const navigate = useNavigate();
  const { confirm } = useConfirm();
  const me = useMe();
  const canEdit = me.can('task.update');
  const keys = [orpc.tasks.key(), orpc.activities.key(), orpc.projects.key(), orpc.cycles.key()];
  const update = useMutation(orpc.tasks.update.mutationOptions(useMutationHandlers(keys)));
  const remove = useMutation(
    orpc.tasks.remove.mutationOptions(
      useMutationHandlers([orpc.tasks.key()], () => void navigate(paths.teamTasks(task.teamId))),
    ),
  );
  const converted = useQuery(
    orpc.projects.convertedFrom.queryOptions({ input: { taskId: task.id } }),
  );
  const convert = useMutation(
    orpc.projects.create.mutationOptions(useMutationHandlers([orpc.projects.key()])),
  );
  const save = (changes: TaskChanges) => update.mutate({ id: task.id, ...changes });
  const saveDescription = useDebounced((description: string) => save({ description }));

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <Breadcrumb>
            <Breadcrumb.List className="gap-1">
              <Breadcrumb.Item>
                <Button variant="ghost" asChild>
                  <Link to={paths.teamTasks(task.teamId)}>
                    <IconChecklist />
                    {team.name}
                  </Link>
                </Button>
              </Breadcrumb.Item>
              <Breadcrumb.Separator />
              <Breadcrumb.Page className="text-sm tabular-nums">
                {taskRef(team.name, task.number)}
              </Breadcrumb.Page>
            </Breadcrumb.List>
          </Breadcrumb>
        </PageHeader.Start>
        <PageHeader.End>
          {converted.data && (
            <Button variant="outline" asChild>
              <Link to={paths.project(converted.data.id)}>
                <IconBriefcase />
                {t('open-project', 'Open project')}
              </Link>
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenu.Trigger asChild>
              <Button variant="ghost" size="icon" aria-label={t('more', 'More')}>
                <IconDots />
              </Button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Content align="end">
              {!converted.data && me.can('project.create') && (
                <DropdownMenu.Item
                  onSelect={() =>
                    convert.mutate(
                      {
                        name: task.name,
                        description: task.description,
                        teamIds: [task.teamId],
                        priority: task.priority,
                        leadId: task.assigneeId,
                        convertedFromId: task.id,
                      },
                      { onSuccess: (project) => void navigate(paths.project(project.id)) },
                    )
                  }
                >
                  <IconBriefcase />
                  {t('convert-to-project', 'Convert to project')}
                </DropdownMenu.Item>
              )}
              {me.can('task.remove') && (
                <DropdownMenu.Item
                  className="text-destructive"
                  onSelect={() =>
                    void confirm({
                      message: t(
                        'delete-task-confirm',
                        'Delete {{ref}}? Its notes and history go with it.',
                        { ref: taskRef(team.name, task.number) },
                      ),
                    }).then(() => remove.mutate({ id: task.id }))
                  }
                >
                  <IconTrash />
                  {t('delete-task', 'Delete task')}
                </DropdownMenu.Item>
              )}
            </DropdownMenu.Content>
          </DropdownMenu>
        </PageHeader.End>
      </PageHeader>
      <DetailLayout
        aside={
          // A disabled fieldset turns off every picker inside; the API refuses the change anyway.
          <fieldset disabled={!canEdit} className="min-w-0 p-4">
            <Properties task={task} team={team} save={save} />
          </fieldset>
        }
        main={
          <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-6 md:px-10">
            <TaskName
              key={task.name}
              task={task}
              disabled={!canEdit}
              onSave={(name) => save({ name })}
            />
            <div className="text-sm">
              <Editor
                key={task.id}
                initialContent={task.description ?? undefined}
                onChange={saveDescription}
                readonly={!canEdit}
                scope={`operation-task-${task.id}`}
                className="h-auto min-h-28"
              />
            </div>
            <Separator />
            <Feed
              contentType="task"
              contentId={task.id}
              teamId={task.teamId}
              currentUserId={me.userId}
            />
          </div>
        }
      />
    </PageContainer>
  );
};

export const TaskDetailPage = () => {
  const { taskId = '' } = useParams();
  const task = useQuery(orpc.tasks.get.queryOptions({ input: { id: taskId } }));
  const team = useQuery({
    ...orpc.teams.get.queryOptions({ input: { id: task.data?.teamId ?? '' } }),
    enabled: Boolean(task.data),
  });

  useLive(
    [`task.${taskId}`],
    [orpc.tasks.get.key({ input: { id: taskId } }), orpc.activities.key()],
  );

  const error = task.error ?? team.error;

  if (error) {
    return (
      <PageContainer>
        <ErrorState error={error} retry={() => void task.refetch()} />
      </PageContainer>
    );
  }

  if (!task.data || !team.data) {
    return (
      <PageContainer>
        <Loading />
      </PageContainer>
    );
  }

  return <TaskView task={task.data} team={team.data} />;
};
