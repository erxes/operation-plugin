import { IconCalendar } from '@tabler/icons-react';
import { Button, Calendar, cn, Popover } from 'erxes-ui';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MemberPicker } from '../components/MemberPicker.tsx';
import { PriorityPicker, ProjectPicker } from '../components/pickers.tsx';
import { shortDate } from '../lib/format.ts';
import { STATUS_TYPES, type Task } from '../lib/types.ts';
import type { RowChanges } from './useTaskChanges.ts';

export const overdue = (task: Task) =>
  task.targetDate !== null &&
  task.statusType !== STATUS_TYPES.completed &&
  task.statusType !== STATUS_TYPES.cancelled &&
  new Date(task.targetDate) < new Date();

/** An empty cell shows its control only on hover or focus, so a row stays quiet. */
const Reveal = ({
  empty,
  width,
  children,
}: {
  empty: boolean;
  /** A fixed column, so the cells line up from row to row. */
  width: 'w-40' | 'w-24';
  children: ReactNode;
}) => (
  <span
    className={cn(
      'flex shrink-0 items-center justify-end',
      width,
      empty && 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100',
    )}
  >
    {children}
  </span>
);

/** The due date, red once it passed; clicking opens a calendar. */
const DueCell = ({
  task,
  disabled,
  onChange,
}: {
  task: Task;
  disabled: boolean;
  onChange: (targetDate: Date | null) => void;
}) => {
  const { t } = useTranslation('operation');
  const [open, setOpen] = useState(false);
  const value = task.targetDate ? new Date(task.targetDate) : undefined;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        disabled={disabled}
        render={
          <Button
            variant="ghost"
            size="sm"
            tone={overdue(task) ? 'destructive' : 'muted'}
            aria-label={
              value
                ? t('due-on', 'Due {{date}}', { date: shortDate(value) })
                : t('set-due-date', 'Set due date')
            }
          />
        }
      >
        <IconCalendar aria-hidden />
        {value ? shortDate(value) : t('due-date', 'Due date')}
      </Popover.Trigger>
      <Popover.Content variant="flush" align="end">
        <Calendar
          mode="single"
          selected={value}
          defaultMonth={value}
          onSelect={(date) => {
            onChange(date ?? null);
            setOpen(false);
          }}
        />
        {value && (
          <div className="border-t p-1">
            <Button
              variant="ghost"
              size="sm"
              className="w-full"
              onClick={() => {
                onChange(null);
                setOpen(false);
              }}
            >
              {t('clear-due-date', 'Clear due date')}
            </Button>
          </div>
        )}
      </Popover.Content>
    </Popover>
  );
};

/** Priority, project, due date and assignee, each changed in place. */
export const RowCells = ({
  task,
  disabled,
  wide,
  showProject,
  onChange,
}: {
  task: Task;
  disabled: boolean;
  wide: boolean;
  showProject: boolean;
  onChange: (changes: RowChanges) => void;
}) => {
  const { t } = useTranslation('operation');

  return (
    <>
      {wide && showProject && (
        <Reveal empty={!task.projectId} width="w-40">
          <ProjectPicker
            variant="ghost"
            className="w-auto max-w-40"
            teamId={task.teamId}
            value={task.projectId}
            display={
              task.projectId ? undefined : (
                <span className="text-muted-foreground">{t('set-project', 'Set project')}</span>
              )
            }
            disabled={disabled}
            onChange={(projectId) => onChange({ projectId })}
          />
        </Reveal>
      )}
      {wide && (
        <Reveal empty={!task.targetDate} width="w-24">
          <DueCell
            task={task}
            disabled={disabled}
            onChange={(targetDate) => onChange({ targetDate })}
          />
        </Reveal>
      )}
      <MemberPicker
        variant="ghost"
        className="w-8 shrink-0"
        teamIds={[task.teamId]}
        value={task.assigneeId}
        disabled={disabled}
        iconOnly
        onChange={(assigneeId) => onChange({ assigneeId })}
      />
    </>
  );
};

/** Priority as an icon button; on a phone it sits beside the title. */
export const PriorityCell = ({
  task,
  disabled,
  onChange,
}: {
  task: Task;
  disabled: boolean;
  onChange: (changes: RowChanges) => void;
}) => (
  <PriorityPicker
    variant="ghost"
    className="w-8 shrink-0"
    value={task.priority}
    disabled={disabled}
    iconOnly
    onChange={(priority) => onChange({ priority: priority ?? 0 })}
  />
);
