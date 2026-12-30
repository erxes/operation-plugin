import { IconClipboardText, IconPlus } from '@tabler/icons-react';
import { Spinner, type TRecordSlotProps, useOpenRecord, usePanelExpanded } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { RecordRows } from '~/components/RecordRows.tsx';
import { ScrollMore } from '~/components/ScrollMore.tsx';
import { ErrorState } from '~/components/States.tsx';
import { useMe } from '~/lib/me.ts';
import type { Project } from '~/lib/types.ts';
import { RelationSection, SectionButton } from '@/contacts/RelationSection.tsx';
import { TASK_TYPE } from '@/tasks/record/taskRecord.ts';
import { useMembers } from '~/lib/members.ts';
import { TaskRecordRow } from '@/tasks/TaskRecordRow.tsx';
import { TaskBoard } from '@/tasks/TasksPage.tsx';
import { useTasks } from '@/tasks/useTasks.ts';
import { Milestones } from '@/projects/Milestones.tsx';
import { ProjectProgress } from '@/projects/ProjectProgress.tsx';
import { ProjectUpdates } from '@/projects/ProjectUpdates.tsx';
import { ProjectDescription } from './ProjectDescription.tsx';
import { useProject } from './projectRecord.ts';

/**
 * In the narrow panel: a Tasks header with its count and Add task, then the project's tasks by
 * status, loading more as they scroll, each opening on top.
 */
const TaskRows = ({ project }: { project: Project }) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const { openNew } = useOpenRecord();
  const query = useTasks({ projectId: project.id, sort: 'status' });
  const tasks = query.data?.pages.flatMap((page) => page.items) ?? [];
  const members = useMembers(tasks.map((task) => task.assigneeId));

  return (
    <div className="p-1">
      <RelationSection
        icon={<IconClipboardText />}
        title={t('tasks', 'Tasks')}
        count={query.data?.pages[0]?.totalCount}
        actions={
          me.can('task.create') && (
            <SectionButton
              label={t('add-task', 'Add task')}
              text={t('add-task', 'Add task')}
              icon={<IconPlus />}
              onClick={() =>
                openNew(TASK_TYPE, { projectId: project.id, projectTeamIds: project.teamIds })
              }
            />
          )
        }
      >
        <RecordRows loading={query.isPending} error={query.error} empty={!tasks.length}>
          {tasks.map((task) => (
            <TaskRecordRow
              key={task.id}
              task={task}
              assignee={members.get(task.assigneeId ?? '')}
            />
          ))}
        </RecordRows>
        {tasks.length > 0 && <ScrollMore query={query} pending={false} />}
      </RelationSection>
    </div>
  );
};

/**
 * Tasks: on the project's own page, the tasks list with its filter bar, board and table; in the
 * panel, a short list. Add task starts one in the project.
 */
export const ProjectTasksTab = ({ contentId }: TRecordSlotProps) => {
  const expanded = usePanelExpanded();
  const { project, error, retry } = useProject(contentId);

  if (error) return <ErrorState error={error} retry={retry} />;

  if (!project) return <Spinner />;

  if (expanded) return <TaskBoard projectId={project.id} projectTeamIds={project.teamIds} />;

  return <TaskRows project={project} />;
};

/** Description, in the panel: its own tab, so Detail is the fields. Its page has it on Overview. */
export const ProjectDescriptionTab = ({ contentId }: TRecordSlotProps) => {
  const { project, error, retry } = useProject(contentId);

  if (error) return <ErrorState error={error} retry={retry} />;

  if (!project) return <Spinner />;

  return (
    <div className="p-3">
      <ProjectDescription project={project} />
    </div>
  );
};

/** Milestones, in the panel: the project's stages with their progress. Its page has them on Overview. */
export const ProjectMilestonesTab = ({ contentId }: TRecordSlotProps) => (
  <div className="p-3">
    <Milestones projectId={contentId} />
  </div>
);

/** Progress: scope, the chart and the breakdown by assignee or team. */
export const ProjectProgressTab = ({ contentId }: TRecordSlotProps) => {
  const { project, error, retry } = useProject(contentId);

  if (error) return <ErrorState error={error} retry={retry} />;

  if (!project) return <Spinner />;

  return (
    <div className="p-3">
      <ProjectProgress project={project} />
    </div>
  );
};

/** Updates: how the project is going, newest first, and a form to post one. */
export const ProjectUpdatesTab = ({ contentId }: TRecordSlotProps) => {
  const { project, error, retry } = useProject(contentId);

  if (error) return <ErrorState error={error} retry={retry} />;

  if (!project) return <Spinner />;

  return (
    <div className="p-3">
      <ProjectUpdates project={project} />
    </div>
  );
};
