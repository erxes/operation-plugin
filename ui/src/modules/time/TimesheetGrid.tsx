import { cn, Table, toIsoDay, useFormat, useOpenRecord } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MemberAvatar } from '~/components/MemberAvatar.tsx';
import { taskRef } from '~/lib/format.ts';
import { memberName, useMember } from '~/lib/members.ts';
import { TASK_TYPE } from '@/tasks/record/taskRecord.ts';
import { formatDuration } from './duration.ts';
import { dayTotals, type TimesheetGroup, type TimesheetRow } from './timesheet.ts';

type Days = { days: string[]; today: string };

/** A day's time, blank when none; today's column is tinted. */
const Cell = ({
  seconds,
  today,
  strong = false,
}: {
  seconds: number | undefined;
  today: boolean;
  strong?: boolean;
}) => (
  <Table.Cell inset="x" numeric tint={today ? 'highlight' : 'none'}>
    <span className={cn('block text-right', strong && 'font-medium')}>
      {seconds ? formatDuration(seconds) : <span className="text-muted-foreground">·</span>}
    </span>
  </Table.Cell>
);

/** A task's week: its reference and name open it in the side panel. */
const TaskLine = ({
  row,
  teamKeys,
  days,
  today,
}: Days & { row: TimesheetRow; teamKeys: Map<string, string> }) => {
  const { open } = useOpenRecord();

  return (
    <Table.Row>
      <Table.Cell inset="x" className="max-w-0">
        <button
          type="button"
          className="flex max-w-full items-center gap-2 text-left text-sm hover:underline"
          onClick={() => open({ contentType: TASK_TYPE, contentId: row.task.id })}
        >
          <span className="shrink-0 text-muted-foreground">
            {taskRef(teamKeys.get(row.task.teamId), row.task.number)}
          </span>
          <span className="min-w-0 truncate">{row.task.name}</span>
        </button>
      </Table.Cell>
      {days.map((day) => (
        <Cell key={day} seconds={row.days.get(day)} today={day === today} />
      ))}
      <Cell seconds={row.total} today={false} strong />
    </Table.Row>
  );
};

/** A member's heading row with their week's totals, then their tasks. */
const MemberLines = ({
  group,
  teamKeys,
  days,
  today,
  heading,
}: Days & { group: TimesheetGroup; teamKeys: Map<string, string>; heading: boolean }) => {
  const member = useMember(group.memberId);

  return (
    <>
      {heading && (
        <Table.Row variant="heading">
          <Table.Cell inset="x">
            <span className="flex items-center gap-2 font-medium">
              <MemberAvatar member={member} />
              {memberName(member)}
            </span>
          </Table.Cell>
          {days.map((day) => (
            <Cell key={day} seconds={group.days.get(day)} today={day === today} strong />
          ))}
          <Cell seconds={group.total} today={false} strong />
        </Table.Row>
      )}
      {group.rows.map((row) => (
        <TaskLine key={row.task.id} row={row} teamKeys={teamKeys} days={days} today={today} />
      ))}
    </>
  );
};

/**
 * A week of logged time, as Harvest's timesheet lays it out: tasks down, days across, totals on
 * the right and at the foot. With more than one member, each heads their own tasks.
 */
export const TimesheetGrid = ({
  groups,
  days,
  teamKeys,
}: {
  groups: TimesheetGroup[];
  days: string[];
  teamKeys: Map<string, string>;
}) => {
  const { t } = useTranslation('operation');
  const format = useFormat();
  const [today] = useState(() => toIsoDay(new Date()));
  const totals = dayTotals(groups);
  const total = groups.reduce((sum, group) => sum + group.total, 0);
  const headings = groups.length > 1;

  return (
    <Table aria-label={t('timesheet', 'Timesheet')} className="table-fixed">
      <Table.Header>
        <Table.Row>
          <Table.Head className="w-full">{t('task', 'Task')}</Table.Head>
          {days.map((day) => (
            <Table.Head key={day} className="w-20 text-right">
              <span className={cn('block', day === today && 'text-foreground')}>
                {format.date(`${day}T12:00:00`, 'EEE')}
              </span>
              <span className="block text-xs font-normal text-muted-foreground">
                {format.date(`${day}T12:00:00`, 'MMM d')}
              </span>
            </Table.Head>
          ))}
          <Table.Head className="w-20 text-right">{t('total', 'Total')}</Table.Head>
        </Table.Row>
      </Table.Header>
      <Table.Body>
        {groups.map((group) => (
          <MemberLines
            key={group.memberId}
            group={group}
            teamKeys={teamKeys}
            days={days}
            today={today}
            heading={headings}
          />
        ))}
      </Table.Body>
      <Table.Footer>
        <Table.Row variant="total">
          <Table.Cell inset="x">
            <span className="font-medium">{t('total', 'Total')}</span>
          </Table.Cell>
          {days.map((day) => (
            <Cell key={day} seconds={totals.get(day)} today={day === today} strong />
          ))}
          <Cell seconds={total} today={false} strong />
        </Table.Row>
      </Table.Footer>
    </Table>
  );
};
