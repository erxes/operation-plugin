import { IconBriefcase, IconDots, IconTrash } from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  Breadcrumb,
  Button,
  buttonVariants,
  DropdownMenu,
  Editor,
  PageContainer,
  PageHeader,
  Separator,
  useConfirm,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { DetailLayout } from '../components/DetailLayout.tsx';
import { RecordMeta } from '../components/RecordMeta.tsx';
import { ErrorState, Loading } from '../components/States.tsx';
import { TitleInput } from '../components/TitleInput.tsx';
import { Feed } from '../feed/Feed.tsx';
import { paths } from '../layout/paths.ts';
import { useLive } from '../lib/live.ts';
import { useMe } from '../lib/me.ts';
import { useMutationHandlers } from '../lib/mutations.ts';
import { useWide } from '../lib/useWide.ts';
import type { Project, ProjectChanges } from '../lib/types.ts';
import { useDebounced } from '../lib/useDebounced.ts';
import { orpc } from '../orpc.ts';
import { TaskBoard } from '../tasks/TasksPage.tsx';
import { Milestones } from './Milestones.tsx';
import { ProjectProgress } from './ProjectProgress.tsx';
import { ProjectProperties } from './ProjectProperties.tsx';

/** Delete, behind the ⋯ button. */
const ProjectMenu = ({ project }: { project: Project }) => {
  const { t } = useTranslation('operation');
  const navigate = useNavigate();
  const { confirm } = useConfirm();

  const remove = useMutation(
    orpc.projects.remove.mutationOptions(
      useMutationHandlers([orpc.projects.key()], () => void navigate(paths.projects)),
    ),
  );

  return (
    <DropdownMenu>
      <DropdownMenu.Trigger
        render={<Button variant="ghost" size="icon" aria-label={t('more', 'More')} />}
      >
        <IconDots />
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="end">
        <DropdownMenu.Item
          variant="destructive"
          onClick={() =>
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
  );
};

/** Breadcrumb, the Overview and Tasks tabs, and the menu. */
const ProjectHeader = ({ project, tab }: { project: Project; tab: 'overview' | 'tasks' }) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const wide = useWide();

  return (
    <PageHeader>
      {/* min-w-0 down to the name lets a long one truncate instead of pushing the menu out. */}
      <PageHeader.Start className="min-w-0 flex-1">
        <Breadcrumb className="min-w-0">
          <Breadcrumb.List className="min-w-0 flex-nowrap">
            <Breadcrumb.Item>
              {/* An icon on a phone, so the name and the tabs fit. */}
              <Link
                to={paths.projects}
                aria-label={wide ? undefined : t('projects', 'Projects')}
                className={buttonVariants({ variant: 'ghost', size: wide ? 'default' : 'icon' })}
              >
                <IconBriefcase />
                {wide && t('projects', 'Projects')}
              </Link>
            </Breadcrumb.Item>
            <Breadcrumb.Separator />
            <Breadcrumb.Page className="min-w-0 max-w-64">
              <span className="block truncate">{project.name}</span>
            </Breadcrumb.Page>
          </Breadcrumb.List>
        </Breadcrumb>
        <nav
          aria-label={t('project-sections', 'Project sections')}
          className="ml-2 flex shrink-0 gap-1"
        >
          {(['overview', 'tasks'] as const).map((section) => (
            <Link
              key={section}
              to={paths.project(project.id, section)}
              aria-current={tab === section ? 'page' : undefined}
              className={buttonVariants({
                size: 'sm',
                variant: tab === section ? 'secondary' : 'ghost',
              })}
            >
              {section === 'overview' ? t('overview', 'Overview') : t('tasks', 'Tasks')}
            </Link>
          ))}
        </nav>
      </PageHeader.Start>
      <PageHeader.End>
        {me.can('project.remove') && <ProjectMenu project={project} />}
      </PageHeader.End>
    </PageHeader>
  );
};

/** Properties beside the name, description, progress, milestones and activity. */
const ProjectOverview = ({
  project,
  canEdit,
  save,
}: {
  project: Project;
  canEdit: boolean;
  save: (changes: ProjectChanges) => void;
}) => {
  const me = useMe();
  const saveDescription = useDebounced((description: string) => save({ description }));

  return (
    <DetailLayout
      aside={
        // A disabled fieldset turns off every picker inside; the API refuses the change anyway.
        <div className="flex flex-col gap-4 p-4">
          <fieldset disabled={!canEdit} className="min-w-0">
            <ProjectProperties project={project} save={save} />
          </fieldset>
          <RecordMeta
            createdBy={project.createdBy}
            createdAt={project.createdAt}
            updatedAt={project.updatedAt}
          />
        </div>
      }
      head={
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-6">
          <TitleInput
            key={project.name}
            value={project.name}
            disabled={!canEdit}
            className="text-2xl"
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
        </div>
      }
      main={
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 pb-6">
          <ProjectProgress project={project} />
          <Milestones projectId={project.id} />
          <Separator />
          <Feed contentType="project" contentId={project.id} currentUserId={me.userId} />
        </div>
      }
    />
  );
};

const ProjectView = ({ project, tab }: { project: Project; tab: 'overview' | 'tasks' }) => {
  const me = useMe();
  const canEdit = me.can('project.update');

  const update = useMutation(
    orpc.projects.update.mutationOptions(
      useMutationHandlers([orpc.projects.key(), orpc.activities.key()]),
    ),
  );

  const save = (changes: ProjectChanges) => update.mutate({ id: project.id, ...changes });

  return (
    <PageContainer>
      <ProjectHeader project={project} tab={tab} />
      {tab === 'tasks' ? (
        <TaskBoard projectId={project.id} projectTeamIds={project.teamIds} />
      ) : (
        <ProjectOverview project={project} canEdit={canEdit} save={save} />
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
