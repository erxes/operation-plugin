import { IconActivityHeartbeat, IconArrowRight } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import {
  Button,
  Skeleton,
  Spinner,
  type TRecordSlotProps,
  useFormat,
  useRecordPanel,
} from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { MemberLabel } from '~/components/MemberAvatar.tsx';
import { ProgressSummary } from '~/components/Progress.tsx';
import { HealthMark } from '~/components/projectIcons.tsx';
import { ErrorState } from '~/components/States.tsx';
import { useLive } from '~/lib/live.ts';
import { useMe } from '~/lib/me.ts';
import { useMember } from '~/lib/members.ts';
import type { Project } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { Milestones } from '@/projects/Milestones.tsx';
import { TimeTotals, useTimeTotals } from '@/time/TimeTotals.tsx';
import { ProjectDescription } from './ProjectDescription.tsx';
import { useProject } from './projectRecord.ts';

/** A titled part of the overview, with a link to the tab that has the whole of it. */
const Part = ({
  title,
  more,
  children,
}: {
  title: string;
  more?: { label: string; tab: string };
  children: ReactNode;
}) => {
  const panel = useRecordPanel();

  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <header className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">{title}</h2>
        {more && panel && (
          <Button variant="ghost" size="sm" tone="muted" onClick={() => panel.setTab(more.tab)}>
            {more.label}
            <IconArrowRight />
          </Button>
        )}
      </header>
      {children}
    </section>
  );
};

/** The newest update: its health, who wrote it and when, and its first lines. */
const LatestUpdate = ({ project }: { project: Project }) => {
  const { t } = useTranslation('operation');
  const format = useFormat();
  const me = useMe();

  const updates = useQuery(
    orpc.projects.updates.queryOptions({ input: { projectId: project.id } }),
  );

  const latest = updates.data?.[0];
  const author = useMember(latest?.createdBy);

  useLive([`project.${project.id}`], [orpc.projects.updates.key()]);

  const more = latest
    ? { label: t('all-updates', 'All updates'), tab: 'updates' }
    : me.can('project.update')
      ? { label: t('post-update', 'Post update'), tab: 'updates' }
      : undefined;

  return (
    <Part title={t('latest-update', 'Latest update')} more={more}>
      {updates.isPending && <Skeleton className="h-20 w-full" />}
      {updates.error && <ErrorState error={updates.error} retry={() => void updates.refetch()} />}
      {updates.data && !latest && (
        <p className="flex items-center gap-2 rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
          <IconActivityHeartbeat className="size-4 shrink-0" aria-hidden />
          {t('no-updates-overview', 'No updates yet. Post one each week to say how it is going.')}
        </p>
      )}
      {latest && (
        <article className="flex flex-col gap-2 rounded-lg border p-3">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <HealthMark health={latest.health} label className="font-medium" />
            <span aria-hidden className="text-muted-foreground">
              ·
            </span>
            <MemberLabel id={latest.createdBy} member={author} />
            <time
              dateTime={latest.createdAt.toISOString()}
              title={format.dateTime(latest.createdAt)}
              className="ml-auto text-xs text-muted-foreground"
            >
              {format.relative(latest.createdAt)}
            </time>
          </div>
          <p className="line-clamp-4 text-sm whitespace-pre-wrap">{latest.body}</p>
        </article>
      )}
    </Part>
  );
};

/** Scope, started and completed, with the bar; the chart is on Progress. */
const ProgressGlance = ({ project }: { project: Project }) => {
  const { t } = useTranslation('operation');
  const progress = useQuery(orpc.projects.progress.queryOptions({ input: { id: project.id } }));

  useLive(['tasks'], [orpc.projects.progress.key()]);

  if (!progress.data || progress.data.total.totalScope === 0) return null;

  return (
    <Part
      title={t('progress', 'Progress')}
      more={{ label: t('see-progress', 'Chart and breakdown'), tab: 'progress' }}
    >
      <div className="flex flex-col gap-3 rounded-lg border p-3">
        <ProgressSummary progress={progress.data.total} />
      </div>
    </Part>
  );
};

/** Time logged on the project's tasks, when any is. */
const TimeGlance = ({ project }: { project: Project }) => {
  const { t } = useTranslation('operation');
  const report = useTimeTotals({ projectId: project.id });

  if (!report.data || report.data.totalSeconds === 0) return null;

  return (
    <Part title={t('time-logged-title', 'Time logged')}>
      <TimeTotals projectId={project.id} />
    </Part>
  );
};

/**
 * Overview, the project's own page opens on it: its description, the latest update, progress at
 * a glance and its milestones, as a project's page reads in Linear. Its fields stay on Detail.
 */
export const ProjectOverviewTab = ({ contentId }: TRecordSlotProps) => {
  const { project, error, retry } = useProject(contentId);

  if (error) return <ErrorState error={error} retry={retry} />;

  if (!project) return <Spinner />;

  return (
    <div className="flex w-full max-w-3xl flex-col gap-8 px-6 py-4">
      <ProjectDescription project={project} />
      <LatestUpdate project={project} />
      <ProgressGlance project={project} />
      <TimeGlance project={project} />
      <Milestones projectId={project.id} />
    </div>
  );
};
