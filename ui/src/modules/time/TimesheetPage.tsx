import { IconChevronLeft, IconChevronRight, IconClock, IconDownload } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import {
  AppBreadcrumb,
  Button,
  type Crumb,
  PageContainer,
  PageHeader,
  Skeleton,
  localTimeZone,
  toIsoDay,
  useFormat,
} from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MemberPicker } from '~/components/MemberPicker.tsx';
import { EmptyState, ErrorState } from '~/components/States.tsx';
import { paths } from '~/layout/paths.ts';
import { download, toCsv } from '~/lib/csv.ts';
import { taskRef } from '~/lib/format.ts';
import { useLive } from '~/lib/live.ts';
import { useMe } from '~/lib/me.ts';
import { memberName, useMembers } from '~/lib/members.ts';
import { orpc } from '~/orpc.ts';
import { formatHours } from './duration.ts';
import { TimesheetGrid } from './TimesheetGrid.tsx';
import { type TimesheetGroup, timesheetOf } from './timesheet.ts';
import { addDays, mondayOf, weekOf } from './week.ts';

/** The week as a spreadsheet: a line per member and task, hours per day. */
const exportWeek = (
  groups: TimesheetGroup[],
  days: string[],
  teamKeys: Map<string, string>,
  names: (memberId: string) => string,
) =>
  download(
    `timesheet-${days[0]}.csv`,
    toCsv(
      groups.flatMap((group) =>
        group.rows.map((row) => ({
          Member: names(group.memberId),
          Task: taskRef(teamKeys.get(row.task.teamId), row.task.number),
          Name: row.task.name,
          ...Object.fromEntries(days.map((day) => [day, formatHours(row.days.get(day) ?? 0)])),
          Hours: formatHours(row.total),
        })),
      ),
    ),
  );

/** Last week, this week or the next, and the days it covers. */
const WeekPicker = ({
  monday,
  onChange,
}: {
  monday: string;
  onChange: (monday: string) => void;
}) => {
  const { t } = useTranslation('operation');
  const format = useFormat();
  const [thisWeek] = useState(() => mondayOf(toIsoDay(new Date())));
  const sunday = addDays(monday, 6);

  return (
    <div className="flex items-center gap-1">
      <Button
        variant="ghost"
        size="icon"
        aria-label={t('previous-week', 'Previous week')}
        onClick={() => onChange(addDays(monday, -7))}
      >
        <IconChevronLeft />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        aria-label={t('next-week', 'Next week')}
        onClick={() => onChange(addDays(monday, 7))}
      >
        <IconChevronRight />
      </Button>
      <span className="px-1 text-sm font-medium" aria-live="polite">
        {format.date(`${monday}T12:00:00`, 'MMM d')} –{' '}
        {format.date(`${sunday}T12:00:00`, 'MMM d, yyyy')}
      </span>
      {monday !== thisWeek && (
        <Button variant="ghost" size="sm" onClick={() => onChange(thisWeek)}>
          {t('this-week', 'This week')}
        </Button>
      )}
    </div>
  );
};

/** The week's grid, or why there is none: loading, failed, or nothing logged. */
const TimesheetBody = ({
  error,
  retry,
  groups,
  days,
  teamKeys,
}: {
  error: Error | null;
  retry: () => void;
  groups: TimesheetGroup[] | undefined;
  days: string[];
  teamKeys: Map<string, string>;
}) => {
  const { t } = useTranslation('operation');

  if (error) return <ErrorState error={error} retry={retry} />;

  if (!groups) {
    return (
      <div className="flex flex-col gap-2" aria-busy>
        {[0, 1, 2].map((index) => (
          <Skeleton key={index} className="h-9" />
        ))}
      </div>
    );
  }

  if (groups.length === 0) {
    return (
      <EmptyState
        icon={<IconClock />}
        title={t('no-time-this-week', 'No time logged this week')}
        description={t(
          'no-time-this-week-hint',
          'Start a timer or log time on a task: it shows here by day.',
        )}
      />
    );
  }

  return <TimesheetGrid groups={groups} days={days} teamKeys={teamKeys} />;
};

/**
 * Logged time for a week: the signed-in member's by default, or another member's, or everyone's.
 * In Operation's sidebar, and in core's Reports with `crumbs`.
 */
export const TimesheetPage = ({ crumbs = [] }: { crumbs?: Crumb[] }) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const [monday, setMonday] = useState(() => mondayOf(toIsoDay(new Date())));
  // Undefined is the signed-in member; null is everyone.
  const [picked, setPicked] = useState<string | null | undefined>(undefined);
  const memberId = picked === undefined ? me.userId : picked;
  const days = weekOf(monday);

  const report = useQuery({
    ...orpc.time.report.queryOptions({
      input: {
        from: days[0],
        to: days[6],
        memberIds: memberId ? [memberId] : undefined,
        timeZone: localTimeZone(),
      },
    }),
    enabled: me.loaded,
  });

  const teams = useQuery(orpc.teams.list.queryOptions({ input: {} }));
  const teamKeys = new Map((teams.data ?? []).map((team) => [team.id, team.key]));

  useLive(me.userId ? [`time.${me.userId}`] : [], [orpc.time.key()]);

  const groups = report.data ? timesheetOf(report.data) : [];
  const members = useMembers(groups.map((group) => group.memberId));

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb
            items={[
              ...crumbs,
              { label: t('timesheet', 'Timesheet'), to: paths.timesheet, icon: IconClock },
            ]}
          />
        </PageHeader.Start>
        <PageHeader.End>
          <Button
            variant="outline"
            disabled={groups.length === 0}
            onClick={() => exportWeek(groups, days, teamKeys, (id) => memberName(members.get(id)))}
          >
            <IconDownload />
            {t('export', 'Export')}
          </Button>
        </PageHeader.End>
      </PageHeader>
      <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
        <WeekPicker monday={monday} onChange={setMonday} />
        <span className="flex-1" />
        <MemberPicker
          variant="outline"
          className="w-60"
          label={t('member', 'Member')}
          none={t('everyone', 'Everyone')}
          value={memberId}
          onChange={setPicked}
        />
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-3">
        <TimesheetBody
          error={report.error}
          retry={() => void report.refetch()}
          groups={report.data ? groups : undefined}
          days={days}
          teamKeys={teamKeys}
        />
      </div>
    </PageContainer>
  );
};
