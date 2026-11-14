import { IconBriefcase, IconDots, IconTrash } from '@tabler/icons-react';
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
  Tabs,
  useConfirm,
} from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { MemberLabel } from '../components/MemberAvatar.tsx';
import { MultiPicker } from '../components/Picker.tsx';
import {
  DateField,
  MemberPicker,
  PriorityPicker,
  ProjectStatusPicker,
  TagsPicker,
} from '../components/pickers.tsx';
import { ProgressBreakdown, ProgressChart, ProgressSummary } from '../components/Progress.tsx';
import { DetailLayout } from '../components/DetailLayout.tsx';
import { PropertyRow } from '../components/PropertyRow.tsx';
import { ErrorState, Loading } from '../components/States.tsx';
import { Feed } from '../feed/Feed.tsx';
import { paths } from '../layout/paths.ts';
import { useLive } from '../lib/live.ts';
import { useMe } from '../lib/me.ts';
import { useMembers } from '../lib/members.ts';
import { useMutationHandlers } from '../lib/mutations.ts';
import type { Project, ProjectChanges } from '../lib/types.ts';
import { useDebounced } from '../lib/useDebounced.ts';
import { orpc } from '../orpc.ts';
import { TaskBoard } from '../tasks/TasksPage.tsx';
import { useTeamsById } from '../tasks/useTasks.ts';
import { Milestones } from './Milestones.tsx';

const ProjectName = ({
  project,
  disabled,
  onSave,
}: {
  project: Project;
  disabled: boolean;
  onSave: (name: string) => void;
}) => {
  const { t } = useTranslation('operation');
  const [name, setName] = useState(project.name);

  return (
    <Input
      aria-label={t('name', 'Name')}
      className="h-auto border-none px-0 text-2xl font-semibold shadow-none focus-visible:ring-0"
      value={name}
      readOnly={disabled}
      maxLength={500}
      onChange={(event) => setName(event.target.value)}
      onBlur={() => {
        const next = name.trim();

        if (!next) setName(project.name);
        else if (next !== project.name) onSave(next);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur();
      }}
    />
  );
};

const ProgressSection = ({ project }: { project: Project }) => {
  const { t } = useTranslation('operation');
  const progress = useQuery(orpc.projects.progress.queryOptions({ input: { id: project.id } }));
  const chart = useQuery(orpc.projects.chart.queryOptions({ input: { id: project.id } }));
  const teams = useTeamsById();
  const members = useMembers((progress.data?.byAssignee ?? []).map((row) => row.assigneeId));

  if (progress.error) return <ErrorState error={progress.error} />;

  if (!progress.data) return null;

  if (progress.data.total.totalScope === 0) {
    return (
      <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
        {t('no-project-scope', 'No tasks in this project yet. Add tasks to track its progress.')}
      </p>
    );
  }

  return (
    <section aria-labelledby="operation-progress" className="flex flex-col gap-4">
      <h2 id="operation-progress" className="text-sm font-semibold">
        {t('progress', 'Progress')}
      </h2>
      <ProgressSummary progress={progress.data.total} />
      {chart.data && <ProgressChart chart={chart.data} />}
      <Tabs defaultValue="assignees">
        <Tabs.List variant="underline">
          <Tabs.Trigger value="assignees" variant="underline">
            {t('assignees', 'Assignees')}
          </Tabs.Trigger>
          {project.teamIds.length > 1 && (
            <Tabs.Trigger value="teams" variant="underline">
              {t('teams', 'Teams')}
            </Tabs.Trigger>
          )}
        </Tabs.List>
        <Tabs.Content value="assignees" className="pt-3">
          <ProgressBreakdown
            rows={progress.data.byAssignee.map((row) => ({
              key: row.assigneeId ?? 'none',
              label: (
                <MemberLabel member={row.assigneeId ? members.get(row.assigneeId) : undefined} />
              ),
              progress: row,
            }))}
          />
        </Tabs.Content>
        <Tabs.Content value="teams" className="pt-3">
          <ProgressBreakdown
            rows={progress.data.byTeam.map((row) => ({
              key: row.teamId,
              label: teams.get(row.teamId)?.name ?? '',
              progress: row,
            }))}
          />
        </Tabs.Content>
      </Tabs>
    </section>
  );
};

const Properties = ({
  project,
  save,
}: {
  project: Project;
  save: (changes: ProjectChanges) => void;
}) => {
  const { t } = useTranslation('operation');
  const teams = useQuery(orpc.teams.list.queryOptions({ input: {} }));

  return (
    <div className="flex flex-col gap-1.5">
      <PropertyRow label={t('status', 'Status')}>
        <ProjectStatusPicker
          variant="ghost"
          className="w-full"
          value={project.status}
          onChange={(status) => save({ status })}
        />
      </PropertyRow>
      <PropertyRow label={t('priority', 'Priority')}>
        <PriorityPicker
          variant="ghost"
          className="w-full"
          value={project.priority}
          onChange={(priority) => save({ priority: priority ?? 0 })}
        />
      </PropertyRow>
      <PropertyRow label={t('lead', 'Lead')}>
        <MemberPicker
          variant="ghost"
          className="w-full"
          label={t('lead', 'Lead')}
          none={t('no-lead', 'No lead')}
          value={project.leadId}
          onChange={(leadId) => save({ leadId })}
        />
      </PropertyRow>
      <PropertyRow label={t('teams', 'Teams')}>
        <MultiPicker
          variant="ghost"
          className="w-full"
          label={t('teams', 'Teams')}
          values={project.teamIds}
          onChange={(teamIds) => teamIds.length > 0 && save({ teamIds })}
          options={(teams.data ?? []).map((team) => ({ value: team.id, label: team.name }))}
        />
      </PropertyRow>
      <PropertyRow label={t('start-date', 'Start date')}>
        <DateField
          value={project.startDate ? new Date(project.startDate) : null}
          onChange={(startDate) => save({ startDate })}
          placeholder={t('set-date', 'Set date')}
        />
      </PropertyRow>
      <PropertyRow label={t('target-date', 'Target date')}>
        <DateField
          value={project.targetDate ? new Date(project.targetDate) : null}
          onChange={(targetDate) => save({ targetDate })}
          placeholder={t('set-date', 'Set date')}
        />
      </PropertyRow>
      <PropertyRow label={t('tags', 'Tags')}>
        <TagsPicker
          variant="ghost"
          className="w-full"
          values={project.tagIds}
          onChange={(tagIds) => save({ tagIds })}
        />
      </PropertyRow>
    </div>
  );
};

const ProjectView = ({ project, tab }: { project: Project; tab: 'overview' | 'tasks' }) => {
  const { t } = useTranslation('operation');
  const navigate = useNavigate();
  const { confirm } = useConfirm();
  const me = useMe();
  const canEdit = me.can('project.update');
  const update = useMutation(
    orpc.projects.update.mutationOptions(
      useMutationHandlers([orpc.projects.key(), orpc.activities.key()]),
    ),
  );
  const remove = useMutation(
    orpc.projects.remove.mutationOptions(
      useMutationHandlers([orpc.projects.key()], () => void navigate(paths.projects)),
    ),
  );
  const save = (changes: ProjectChanges) => update.mutate({ id: project.id, ...changes });
  const saveDescription = useDebounced((description: string) => save({ description }));

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <Breadcrumb>
            <Breadcrumb.List className="gap-1">
              <Breadcrumb.Item>
                <Button variant="ghost" asChild>
                  <Link to={paths.projects}>
                    <IconBriefcase />
                    {t('projects', 'Projects')}
                  </Link>
                </Button>
              </Breadcrumb.Item>
              <Breadcrumb.Separator />
              <Breadcrumb.Page className="max-w-64 truncate text-sm">
                {project.name}
              </Breadcrumb.Page>
            </Breadcrumb.List>
          </Breadcrumb>
          <nav aria-label={t('project-sections', 'Project sections')} className="ml-2 flex gap-1">
            {(['overview', 'tasks'] as const).map((section) => (
              <Button
                key={section}
                asChild
                size="sm"
                variant={tab === section ? 'secondary' : 'ghost'}
              >
                <Link
                  to={paths.project(project.id, section)}
                  aria-current={tab === section ? 'page' : undefined}
                >
                  {section === 'overview' ? t('overview', 'Overview') : t('tasks', 'Tasks')}
                </Link>
              </Button>
            ))}
          </nav>
        </PageHeader.Start>
        <PageHeader.End>
          {me.can('project.remove') && (
            <DropdownMenu>
              <DropdownMenu.Trigger asChild>
                <Button variant="ghost" size="icon" aria-label={t('more', 'More')}>
                  <IconDots />
                </Button>
              </DropdownMenu.Trigger>
              <DropdownMenu.Content align="end">
                <DropdownMenu.Item
                  className="text-destructive"
                  onSelect={() =>
                    void confirm({
                      message: t(
                        'delete-project-confirm',
                        'Delete {{name}}? A project with tasks cannot be deleted; move or delete them first.',
                        { name: project.name },
                      ),
                    }).then(() => remove.mutate({ id: project.id }))
                  }
                >
                  <IconTrash />
                  {t('delete-project', 'Delete project')}
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu>
          )}
        </PageHeader.End>
      </PageHeader>
      {tab === 'tasks' ? (
        <TaskBoard projectId={project.id} projectTeamIds={project.teamIds} />
      ) : (
        <DetailLayout
          aside={
            // A disabled fieldset turns off every picker inside; the API refuses the change anyway.
            <fieldset disabled={!canEdit} className="min-w-0 p-4">
              <Properties project={project} save={save} />
            </fieldset>
          }
          main={
            <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-6 md:px-10">
              <ProjectName
                key={project.name}
                project={project}
                disabled={!canEdit}
                onSave={(name) => save({ name })}
              />
              <div className="text-sm">
                <Editor
                  key={project.id}
                  initialContent={project.description ?? undefined}
                  onChange={saveDescription}
                  readonly={!canEdit}
                  scope={`operation-project-${project.id}`}
                  className="h-auto min-h-24"
                />
              </div>
              <ProgressSection project={project} />
              <Milestones projectId={project.id} />
              <Separator />
              <Feed contentType="project" contentId={project.id} currentUserId={me.userId} />
            </div>
          }
        />
      )}
    </PageContainer>
  );
};

export const ProjectDetailPage = () => {
  const { projectId = '', tab } = useParams();
  const project = useQuery(orpc.projects.get.queryOptions({ input: { id: projectId } }));

  useLive([`project.${projectId}`, 'tasks'], [orpc.projects.key(), orpc.milestones.key()]);

  if (project.error) {
    return (
      <PageContainer>
        <ErrorState error={project.error} retry={() => void project.refetch()} />
      </PageContainer>
    );
  }

  if (!project.data) {
    return (
      <PageContainer>
        <Loading />
      </PageContainer>
    );
  }

  return <ProjectView project={project.data} tab={tab === 'tasks' ? 'tasks' : 'overview'} />;
};
