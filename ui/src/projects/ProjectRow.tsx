import { IconArrowDown, IconArrowUp } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Button, cn, toast, useOpenRecord } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { DateField } from '../components/DateField.tsx';
import { MemberAvatar } from '../components/MemberAvatar.tsx';
import { MemberPicker } from '../components/MemberPicker.tsx';
import { PriorityPicker, ProjectStatusPicker } from '../components/pickers.tsx';
import { ProgressBar } from '../components/Progress.tsx';
import { paths } from '../layout/paths.ts';
import { percent } from '../lib/format.ts';
import type { Member } from '../lib/members.ts';
import { useMutationHandlers } from '../lib/mutations.ts';
import type { Progress, ProjectChanges, ProjectSummary } from '../lib/types.ts';
import { orpc } from '../orpc.ts';
import { plainClick } from '../tasks/useOpenTask.ts';
import { PROJECT_TYPE } from './record/projectRecord.ts';
import type { ProjectView, Sort } from './useProjectList.ts';

/** Column widths, shared by the header and the rows. */
const COLUMNS = {
  teams: 'w-40 min-w-0 shrink-0',
  lead: 'w-40 min-w-0 shrink-0',
  targetDate: 'w-32 shrink-0',
  progress: 'flex w-32 shrink-0 items-center gap-2',
};

const useProjectUpdate = () => {
  const { t } = useTranslation('operation');

  return useMutation(
    orpc.projects.update.mutationOptions(
      useMutationHandlers([orpc.projects.key()], () =>
        toast({ title: t('project-updated', 'Project updated') }),
      ),
    ),
  );
};

const ProgressCell = ({ progress }: { progress: Progress | undefined }) => (
  <span className={COLUMNS.progress}>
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
    <li className="flex h-11 items-center gap-2 border-b px-2 text-sm hover:bg-accent/50">
      <ProjectStatusPicker
        variant="ghost"
        iconOnly
        className="w-8 shrink-0"
        disabled={!canEdit}
        value={project.status}
        onChange={(status) => change({ status })}
      />
      <ProjectLink project={project} />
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
        <MemberAvatar member={lead} />
      )}
      {wide && (
        <span className={COLUMNS.targetDate}>
          <DateField
            label={t('target-date', 'Target date')}
            value={project.targetDate ? new Date(project.targetDate) : null}
            onChange={(targetDate) => change({ targetDate })}
            placeholder={t('target-date', 'Target date')}
          />
        </span>
      )}
      {wide && <ProgressCell progress={progress} />}
    </li>
  );
};

/** A column's sort button: a first click sorts by it, the next one flips it. */
const SortButton = ({
  sort,
  label,
  view,
  className,
}: {
  sort: Sort;
  label: string;
  view: ProjectView;
  className: string;
}) => {
  const { t } = useTranslation('operation');
  const active = view.sort === sort;
  const Arrow = view.descending ? IconArrowUp : IconArrowDown;

  return (
    <span className={className}>
      <Button
        variant="ghost"
        size="sm"
        aria-pressed={active}
        aria-label={t('sort-by', 'Sort by {{column}}', { column: label })}
        onClick={() => view.set({ sort, desc: active && !view.descending ? '1' : null })}
      >
        {label}
        {active && <Arrow className="size-3.5" aria-hidden />}
      </Button>
    </span>
  );
};

/** The column titles over a wide list; each one sorts. */
export const ProjectListHeader = ({
  view,
  showTeams,
}: {
  view: ProjectView;
  showTeams: boolean;
}) => {
  const { t } = useTranslation('operation');

  return (
    <div className="flex h-9 items-center gap-2 border-b bg-muted px-2 text-xs text-muted-foreground">
      {/* Status and priority are icons here; the sort menu above sorts by them. */}
      <span className="w-8 shrink-0" />
      <SortButton sort="name" label={t('name', 'Name')} view={view} className="min-w-0 flex-1" />
      {showTeams && <span className={cn(COLUMNS.teams, 'px-3')}>{t('teams', 'Teams')}</span>}
      <span className="w-8 shrink-0" />
      <SortButton sort="lead" label={t('lead', 'Lead')} view={view} className={COLUMNS.lead} />
      <SortButton
        sort="targetDate"
        label={t('target-date', 'Target date')}
        view={view}
        className={COLUMNS.targetDate}
      />
      <SortButton
        sort="progress"
        label={t('progress', 'Progress')}
        view={view}
        className={COLUMNS.progress}
      />
    </div>
  );
};
