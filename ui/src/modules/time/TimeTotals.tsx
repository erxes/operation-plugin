import { useQuery } from '@tanstack/react-query';
import { localTimeZone, Skeleton } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { MemberLabel } from '~/components/MemberAvatar.tsx';
import { ErrorState } from '~/components/States.tsx';
import { percent } from '~/lib/format.ts';
import { useMembers } from '~/lib/members.ts';
import { orpc } from '~/orpc.ts';
import { formatDuration } from './duration.ts';

/** The time logged on a project's or a cycle's tasks, days in the member's time zone. */
export const useTimeTotals = (filter: { projectId?: string; cycleId?: string }) =>
  useQuery(orpc.time.report.queryOptions({ input: { ...filter, timeZone: localTimeZone() } }));

/** A member's share as a bar the width of their part of the most anyone logged. */
const ShareBar = ({ share }: { share: number }) => {
  const cssVariables: Record<`--${string}`, string> = { '--bar-width': `${share}%` };

  return (
    <span className="flex h-1.5 w-full overflow-hidden rounded-full bg-muted">
      <span aria-hidden className="w-(--bar-width) bg-primary" style={cssVariables} />
    </span>
  );
};

/** Logged time summed per member, most first. */
const byMember = (rows: { memberId: string; seconds: number }[]) => {
  const totals = new Map<string, number>();

  for (const row of rows) totals.set(row.memberId, (totals.get(row.memberId) ?? 0) + row.seconds);

  return [...totals]
    .map(([memberId, seconds]) => ({ memberId, seconds }))
    .toSorted((a, b) => b.seconds - a.seconds);
};

/**
 * The time logged on a project's or a cycle's tasks: the total, then each member's share.
 * `empty` shows when none is logged; without it, nothing does.
 */
export const TimeTotals = ({
  projectId,
  cycleId,
  empty,
}: {
  projectId?: string;
  cycleId?: string;
  empty?: string;
}) => {
  const { t } = useTranslation('operation');

  const report = useTimeTotals({ projectId, cycleId });

  const members = byMember(report.data?.rows ?? []);
  const names = useMembers(members.map((member) => member.memberId));

  if (report.error) return <ErrorState error={report.error} retry={() => void report.refetch()} />;

  if (!report.data) return <Skeleton className="h-20 w-full" />;

  if (report.data.totalSeconds === 0) {
    return empty ? <p className="text-sm text-muted-foreground">{empty}</p> : null;
  }

  const most = members[0]?.seconds ?? 0;

  return (
    <div className="flex flex-col gap-3 rounded-lg border p-3">
      <p className="flex items-baseline gap-2 text-sm">
        <span className="text-muted-foreground">{t('time-logged-total', 'Logged in all')}</span>
        <span className="text-base font-semibold tabular-nums">
          {formatDuration(report.data.totalSeconds)}
        </span>
      </p>
      <ul aria-label={t('time-by-member', 'Time by member')} className="flex flex-col gap-2">
        {members.map((member) => (
          <li key={member.memberId} className="grid grid-cols-3 items-center gap-3 text-sm">
            <MemberLabel id={member.memberId} member={names.get(member.memberId)} />
            <ShareBar share={percent(member.seconds, most)} />
            <span className="text-right tabular-nums">{formatDuration(member.seconds)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
};
