import { IconChevronDown, IconChevronRight } from '@tabler/icons-react';
import { cn, useFormat } from 'erxes-ui';
import type { MouseEvent, ReactNode, RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { StatusIcon } from '~/components/icons.tsx';
import { taskRef } from '~/lib/format.ts';
import type { Status, Task, Team } from '~/lib/types.ts';
import type { Dates } from './reschedule.ts';
import { TimelineBar } from './TimelineBar.tsx';
import { TimelineHeader, TimelineMarks } from './TimelineHeader.tsx';
import {
  addDays,
  dayInside,
  dayWidthOf,
  daysBetween,
  startOfDay,
  type TimelineWindow,
} from './timelineScale.ts';
import type { TimelineGroup } from './useTimeline.ts';

export type GridProps = {
  scroller: RefObject<HTMLDivElement | null>;
  window: TimelineWindow;
  groups: TimelineGroup[];
  folded: Set<string>;
  onFold: (key: string) => void;
  teams: Map<string, Team>;
  statuses: Map<string, Status[]>;
  today: Date;
  /** The project's target date, as a line down the grid. */
  due: Date | null;
  format: (dates: Dates) => string;
  onOpen: (task: Task) => void;
  onChange?: (task: Task, dates: Dates) => void;
  /** A double click on a row's empty space starts a task on that day. */
  onCreate?: (day: Date, group: TimelineGroup) => void;
};

/** What a row needs: everything but the scrolling element. */
type RowProps = Omit<GridProps, 'scroller'>;

const ROW = 'flex h-9 border-b';

const LABEL =
  'sticky left-0 z-10 flex w-(--label-width) shrink-0 items-center gap-2 border-r bg-background px-3';

/** The day under the pointer in a row's track. */
const dayAt = (event: MouseEvent<HTMLElement>, window: TimelineWindow) => {
  const box = event.currentTarget.getBoundingClientRect();

  return addDays(window.from, Math.floor((event.clientX - box.left) / dayWidthOf(window.scale)));
};

/** A row's track; a double click on its empty space starts a task there. */
const Track = ({
  window,
  onCreate,
  children,
}: {
  window: TimelineWindow;
  onCreate?: (day: Date) => void;
  children?: ReactNode;
}) => (
  <div
    className="relative w-(--track-width) shrink-0 overflow-x-clip"
    onDoubleClick={(event) => {
      if (onCreate && event.target === event.currentTarget) onCreate(dayAt(event, window));
    }}
  >
    {children}
  </div>
);

/** A milestone's or project's due date on its group row: a diamond where the day ends, and the date. */
const DueMark = ({ group, window }: { group: TimelineGroup; window: TimelineWindow }) => {
  const { t } = useTranslation('operation');
  const { date } = useFormat();
  const due = group.due && daysBetween(window.from, startOfDay(group.due));

  if (!group.due || !dayInside(window, due)) return null;

  const dayWidth = dayWidthOf(window.scale);
  // Near the window's end the date goes before the diamond, so the edge doesn't cut it.
  const before = (window.days - due - 1) * dayWidth < 96;

  const cssVariables: Record<`--${string}`, string> = {
    // The diamond's middle on the day's end; before, the box ends just past the diamond.
    '--due-left': `${(due + 1) * dayWidth + (before ? 4 : 0)}px`,
  };

  return (
    <span
      className={cn(
        'pointer-events-none absolute inset-y-0 left-(--due-left) flex items-center gap-1.5 text-xs whitespace-nowrap text-muted-foreground',
        before ? '-translate-x-full flex-row-reverse' : '-translate-x-1',
      )}
      style={cssVariables}
    >
      <span aria-hidden className="size-2 shrink-0 rotate-45 rounded-xs bg-muted-foreground" />
      {t('timeline-due', 'Due {{date}}', { date: date(group.due, 'MMM d') })}
    </span>
  );
};

const GroupRow = ({
  group,
  folded,
  onFold,
  props,
}: {
  group: TimelineGroup;
  folded: boolean;
  onFold: () => void;
  props: RowProps;
}) => {
  const Chevron = folded ? IconChevronRight : IconChevronDown;

  return (
    <div className={cn(ROW, 'bg-muted/40')}>
      <button
        type="button"
        aria-expanded={!folded}
        className={cn(LABEL, 'bg-muted text-left text-sm font-medium')}
        onClick={onFold}
      >
        <Chevron className="size-4 shrink-0 text-muted-foreground" />
        <span className="truncate">{group.name}</span>
        <span className="ml-auto text-xs text-muted-foreground">{group.tasks.length}</span>
      </button>
      <Track
        window={props.window}
        onCreate={props.onCreate && ((day) => props.onCreate?.(day, group))}
      >
        <DueMark group={group} window={props.window} />
      </Track>
    </div>
  );
};

const TaskLine = ({
  task,
  group,
  props,
}: {
  task: Task;
  group: TimelineGroup;
  props: RowProps;
}) => {
  const team = props.teams.get(task.teamId);
  const status = props.statuses.get(task.teamId)?.find((item) => item.id === task.statusId);
  const color = status?.color || 'var(--primary)';

  return (
    <div className={ROW}>
      <button
        type="button"
        className={cn(LABEL, 'text-left text-sm hover:bg-accent')}
        onClick={() => props.onOpen(task)}
      >
        <StatusIcon type={task.statusType} color={status?.color} className="size-4 shrink-0" />
        <span className="shrink-0 text-xs text-muted-foreground">
          {taskRef(team?.key, task.number)}
        </span>
        <span className="truncate">{task.name}</span>
      </button>
      <Track
        window={props.window}
        onCreate={props.onCreate && ((day) => props.onCreate?.(day, group))}
      >
        <TimelineBar
          task={task}
          teamKey={team?.key}
          color={color}
          window={props.window}
          format={props.format}
          onChange={props.onChange && ((dates) => props.onChange?.(task, dates))}
          onOpen={() => props.onOpen(task)}
        />
      </Track>
    </div>
  );
};

/** The scrolling grid: a sticky header and task names, the bars, today and due-date lines. */
export const TimelineGrid = ({ scroller, ...props }: GridProps) => {
  const { t } = useTranslation('operation');
  const { window, groups, folded } = props;
  const dayWidth = dayWidthOf(window.scale);
  const due = props.due && daysBetween(window.from, startOfDay(props.due));

  const cssVariables: Record<`--${string}`, string> = {
    '--label-width': 'min(280px, 40cqw)',
    '--track-width': `${window.days * dayWidth}px`,
  };

  return (
    <div ref={scroller} className="relative min-h-0 flex-1 overflow-auto" style={cssVariables}>
      <div className="relative min-h-full w-max">
        <TimelineMarks window={window} today={daysBetween(window.from, props.today)} due={due} />
        <div className="sticky top-0 z-20 flex border-b bg-background">
          <div className={cn(LABEL, 'z-30 text-xs text-muted-foreground')}>
            {t('tasks', 'Tasks')}
          </div>
          <TimelineHeader window={window} today={daysBetween(window.from, props.today)} />
        </div>
        {groups.map((group) => (
          <div key={group.key}>
            {group.name && (
              <GroupRow
                group={group}
                folded={folded.has(group.key)}
                onFold={() => props.onFold(group.key)}
                props={props}
              />
            )}
            {!folded.has(group.key) &&
              group.tasks.map((task) => (
                <TaskLine key={task.id} task={task} group={group} props={props} />
              ))}
          </div>
        ))}
        {props.onCreate && (
          <div className={ROW}>
            <div className={cn(LABEL, 'text-xs text-muted-foreground')}>
              {t('timeline-add-hint', 'Double-click a day to add a task')}
            </div>
            <Track
              window={window}
              onCreate={(day) =>
                props.onCreate?.(day, {
                  key: 'new',
                  name: '',
                  due: null,
                  tasks: [],
                  projectId: undefined,
                })
              }
            />
          </div>
        )}
      </div>
    </div>
  );
};
