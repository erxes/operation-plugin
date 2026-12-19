import { IconCalendar } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { cn, DateField, toast, useOpenRecord } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { MemberAvatar } from '~/components/MemberAvatar.tsx';
import { MemberPicker } from '~/components/MemberPicker.tsx';
import { PriorityPicker } from '~/components/pickers.tsx';
import { HealthMark } from '~/components/projectIcons.tsx';
import { ProjectStatusPicker } from '~/components/projectPickers.tsx';
import { isProjectClosed } from '~/lib/projectStatus.ts';
import { ProgressBar } from '~/components/Progress.tsx';
import { paths } from '~/layout/paths.ts';
import { fromIsoDay, isoDayOf, percent } from '~/lib/format.ts';
import type { Member } from '~/lib/members.ts';
import { useMutationHandlers } from '~/lib/mutations.ts';
import type { Progress, ProjectChanges, ProjectSummary } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { plainClick } from '@/tasks/useOpenTask.ts';
import { PROJECT_TYPE } from './record/projectRecord.ts';

/** Column widths, the same in every row. */
const COLUMNS = {
  teams: 'w-40 min-w-0 shrink-0',
  lead: 'w-40 min-w-0 shrink-0',
  targetDate: 'w-32 shrink-0',
  progress: 'flex w-32 shrink-0 items-center gap-2',
};

/** A change to one project from a list's row or cell. */
export const useProjectUpdate = () => {
  const { t } = useTranslation('operation');

  return useMutation(
    orpc.projects.update.mutationOptions(
      useMutationHandlers([orpc.projects.key()], () =>
        toast({ title: t('project-updated', 'Project updated') }),
      ),
    ),
  );
};

/** How much of the project's scope is done, as a bar and a share. */
export const ProgressCell = ({
  progress,
  className = COLUMNS.progress,
}: {
  progress: Progress | undefined;
  className?: string;
}) => (
  <span className={className}>
    <ProgressBar
      progress={progress ?? { totalScope: 0, totalStartedScope: 0, totalCompletedScope: 0 }}
    />
    <span className="w-9 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
      {/* Unknown until its summary loads (or if that failed): a dash, not 0%. */}
      {progress ? `${percent(progress.totalCompletedScope, progress.totalScope)}%` : '–'}
    </span>
  </span>
);

/** The project's name, opening it in core's panel; a modified click keeps the link's own. */
const ProjectLink = ({ project }: { project: ProjectSummary }) => {
  const { open } = useOpenRecord();

  return (
    <Link
      to={paths.project(project.id)}
      className="min-w-0 flex-1 truncate font-medium hover:underline"
      onClick={(event) => {
        if (!plainClick(event)) return;
        event.preventDefault();
        open({ contentType: PROJECT_TYPE, contentId: project.id });
      }}
    >
      {project.name}
    </Link>
  );
};

/**
 * One project: status, name, teams, priority, lead, target date and progress.
 * Status, priority, lead and target date change in place for those allowed.
 */
export const ProjectRow = ({
  project,
  lead,
  teamNames,
  progress,
  wide,
  canEdit,
}: {
  project: ProjectSummary;
  lead: Member | undefined;
  teamNames: string | null;
  progress: Progress | undefined;
  wide: boolean;
  canEdit: boolean;
}) => {
  const { t } = useTranslation('operation');
  const update = useProjectUpdate();
  const change = (changes: ProjectChanges) => update.mutate({ id: project.id, ...changes });

  return (
    <>
      <ProjectStatusPicker
        variant="ghost"
        iconOnly
        className="w-8 shrink-0"
        disabled={!canEdit}
        value={project.status}
        onChange={(status) => change({ status })}
      />
      <ProjectLink project={project} />
      {project.health && !isProjectClosed(project.status) && (
        <HealthMark health={project.health} label={wide} />
      )}
      {wide && teamNames !== null && (
        <span className={cn(COLUMNS.teams, 'truncate text-xs text-muted-foreground')}>
          {teamNames}
        </span>
      )}
      <PriorityPicker
        variant="ghost"
        iconOnly
        className="w-8 shrink-0"
        disabled={!canEdit}
        value={project.priority}
        onChange={(priority) => change({ priority: priority ?? 0 })}
      />
      {wide ? (
        <span className={COLUMNS.lead}>
          <MemberPicker
            variant="ghost"
            className="w-full"
            label={t('lead', 'Lead')}
            none={t('no-lead', 'No lead')}
            disabled={!canEdit}
            value={project.leadId}
            onChange={(leadId) => change({ leadId })}
          />
        </span>
      ) : (
        <MemberAvatar member={lead} pending={Boolean(project.leadId)} />
      )}
      {wide && (
        <span className={COLUMNS.targetDate}>
          <DateField
            aria-label={t('target-date', 'Target date')}
            variant="field"
            disabled={!canEdit}
            value={isoDayOf(project.targetDate)}
            onSave={(day) => change({ targetDate: fromIsoDay(day) })}
            placeholder={t('target-date', 'Target date')}
          >
            <IconCalendar aria-hidden />
          </DateField>
        </span>
      )}
      {wide && <ProgressCell progress={progress} />}
    </>
  );
};
