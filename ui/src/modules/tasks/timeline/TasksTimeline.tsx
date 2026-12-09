import { IconChevronLeft, IconChevronRight } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Button, Empty, Spinner, toIsoDay, useFormat, useOpenRecord } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ErrorState } from '~/components/States.tsx';
import { useMe } from '~/lib/me.ts';
import type { Task, TaskFilter } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { TASK_TYPE } from '@/tasks/record/taskRecord.ts';
import { useOpenTask } from '@/tasks/useOpenTask.ts';
import { useTaskUpdate } from '@/tasks/useTaskChanges.ts';
import { useTeamStatuses, useTeamsById } from '@/tasks/useTasks.ts';
import type { Dates } from './reschedule.ts';
import { TimelineGrid } from './TimelineGrid.tsx';
import { TimelineToolbar } from './TimelineToolbar.tsx';
import {
  type Grouping,
  type TimelineGroup,
  useScheduledTasks,
  useTimelineGroups,
} from './useTimeline.ts';
import { useFormatDates, useTimelineWindow } from './useTimelineWindow.ts';

type Props = {
  filter: TaskFilter;
  teamId?: string;
  projectId?: string;
  projectTeamIds?: string[];
  cycleId?: string;
};

/** What the member may do on the grid: open a task, change its dates, start one on a day. */
const useGridActions = ({ teamId, projectId, projectTeamIds, cycleId }: Omit<Props, 'filter'>) => {
  const me = useMe();
  const { change } = useTaskUpdate();
  const openTask = useOpenTask();
  const { openNew } = useOpenRecord();

  const create = (day: Date, group: TimelineGroup) =>
    openNew(TASK_TYPE, {
      teamId,
      projectId: group.projectId ?? projectId,
      projectTeamIds: group.projectTeamIds ?? projectTeamIds,
      cycleId,
      milestoneId: group.milestoneId,
      startDate: toIsoDay(day),
      targetDate: toIsoDay(day),
    });

  return {
    onOpen: (task: { id: string }) => openTask(task.id),
    onChange: me.can('task.update')
      ? (task: Task, dates: Dates) => void change(task, dates)
      : undefined,
    onCreate: me.can('task.create') ? create : undefined,
  };
};

/** Groups folded away on this page. */
const useFolded = () => {
  const [folded, setFolded] = useState<Set<string>>(() => new Set());

  const onFold = (key: string) =>
    setFolded((before) => {
      const next = new Set(before);

      if (!next.delete(key)) next.add(key);

      return next;
    });

  return { folded, onFold };
};

/** How many tasks are in view and how many have no dates; the keyboard help for the bars. */
const TimelineFooter = ({
  scheduled,
  unscheduled,
  capped,
}: {
  scheduled: number;
  unscheduled: string;
  capped: boolean;
}) => {
  const { t } = useTranslation('operation');

  return (
    <>
      <output className="block shrink-0 border-t px-3 py-1.5 text-xs text-muted-foreground">
        {t('timeline-counts', '{{scheduled}} in view · {{unscheduled}} without dates', {
          scheduled,
          unscheduled,
        })}
        {capped &&
          ` · ${t('timeline-capped', 'Showing the first 500. Narrow the filter or the dates to see the rest.')}`}
      </output>
      <p id="operation-timeline-help" className="sr-only">
        {t(
          'timeline-help',
          'Drag the bar or press the arrow keys to move its dates, Shift for a week. Its ends change the start and due dates the same way.',
        )}
      </p>
    </>
  );
};

/** An empty window, with a way to the nearest tasks on either side when there are some. */
const NothingScheduled = ({
  previous,
  next,
  onShow,
}: {
  previous: Date | null;
  next: Date | null;
  onShow: (day: Date) => void;
}) => {
  const { t } = useTranslation('operation');
  const { date } = useFormat();

  const goTo = (day: Date) =>
    t('timeline-go-to', 'Go to {{date}}', { date: date(day, 'MMM d, yyyy') });

  return (
    <Empty className="pointer-events-none absolute inset-x-0 top-24">
      <Empty.Header>
        <Empty.Title>{t('timeline-empty', 'Nothing scheduled in these dates')}</Empty.Title>
        <Empty.Description>
          {t(
            'timeline-empty-hint',
            'Move to other dates, or give tasks a start or due date to see them here.',
          )}
        </Empty.Description>
      </Empty.Header>
      {(previous ?? next) && (
        <Empty.Content className="pointer-events-auto flex-row justify-center">
          {previous && (
            <Button variant="outline" size="sm" onClick={() => onShow(previous)}>
              <IconChevronLeft />
              {goTo(previous)}
            </Button>
          )}
          {next && (
            <Button variant="outline" size="sm" onClick={() => onShow(next)}>
              {goTo(next)}
              <IconChevronRight />
            </Button>
          )}
        </Empty.Content>
      )}
    </Empty>
  );
};

/**
 * Tasks as bars across a calendar, for planning: drag a bar to move its dates or an end to change
 * one, double-click a row to start a task on that day. On a project, rows group by milestone.
 */
export const TasksTimeline = ({ filter, ...scope }: Props) => {
  const { projectId } = scope;
  const { count } = useFormat();
  const { window, scroller, today, setScale, step, showToday, show } = useTimelineWindow();
  const [grouping, setGrouping] = useState<Grouping>(projectId ? 'milestone' : 'project');
  const scheduled = useScheduledTasks(filter, window);
  const tasks = scheduled.data?.items ?? [];
  const groups = useTimelineGroups(tasks, grouping, projectId);
  const statuses = useTeamStatuses(tasks.map((task) => task.teamId));
  const teams = useTeamsById();
  const folding = useFolded();
  const format = useFormatDates();
  const actions = useGridActions(scope);

  const project = useQuery({
    ...orpc.projects.get.queryOptions({ input: { id: projectId ?? '' } }),
    enabled: Boolean(projectId),
  });

  if (scheduled.error) {
    return <ErrorState error={scheduled.error} retry={() => void scheduled.refetch()} />;
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <TimelineToolbar
        window={window}
        onScale={setScale}
        onStep={step}
        onToday={showToday}
        grouping={{
          value: grouping,
          options: projectId ? ['milestone', 'none'] : ['project', 'none'],
          onChange: setGrouping,
        }}
      />
      {/* The names take up to 40% of this box: a project's narrow tab or a whole page. */}
      <div className="@container relative flex min-h-0 flex-1 flex-col">
        <TimelineGrid
          scroller={scroller}
          window={window}
          today={today}
          groups={groups}
          {...folding}
          teams={teams}
          statuses={statuses}
          due={project.data?.targetDate ?? null}
          format={format}
          {...actions}
        />
        {/* Loading, or the last dates' or filter's bars shown while the new ones load. */}
        {(scheduled.isPending || scheduled.isPlaceholderData) && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <Spinner />
          </div>
        )}
        {scheduled.isSuccess && tasks.length === 0 && (
          <NothingScheduled
            previous={scheduled.data.previous}
            next={scheduled.data.next}
            onShow={show}
          />
        )}
      </div>
      <TimelineFooter
        scheduled={tasks.length}
        unscheduled={count(
          scheduled.data?.unscheduledCount ?? 0,
          scheduled.data?.unscheduledCapped,
        )}
        capped={scheduled.data?.capped ?? false}
      />
    </div>
  );
};
