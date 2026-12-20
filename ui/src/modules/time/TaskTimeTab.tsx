import { useQuery } from '@tanstack/react-query';
import { PanelSection, Spinner, type TRecordSlotProps } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { MemberAvatar } from '~/components/MemberAvatar.tsx';
import { ErrorState } from '~/components/States.tsx';
import { memberName, useMember } from '~/lib/members.ts';
import { orpc } from '~/orpc.ts';
import { formatDuration } from './duration.ts';
import { TaskTimeSection, useTaskTime } from './TaskTime.tsx';

/** Each member's share of the task's time, most first. */
const MemberTotal = ({ memberId, seconds }: { memberId: string; seconds: number }) => {
  const member = useMember(memberId);

  return (
    <li className="flex items-center gap-2 text-sm">
      <MemberAvatar member={member} />
      <span className="min-w-0 flex-1 truncate">{memberName(member)}</span>
      <span className="font-medium tabular-nums">{formatDuration(seconds)}</span>
    </li>
  );
};

/** The Time tab: every entry to change, and each member's share. */
export const TaskTimeTab = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('operation');
  const query = useTaskTime(contentId);
  const task = useQuery(orpc.tasks.get.queryOptions({ input: { id: contentId } }));
  const error = query.error ?? task.error;

  if (error) {
    return (
      <ErrorState
        error={error}
        retry={() => {
          void query.refetch();
          void task.refetch();
        }}
      />
    );
  }

  if (!query.data || !task.data) return <Spinner />;

  const { byMember } = query.data;

  return (
    <div className="flex max-w-3xl flex-col gap-4 p-3">
      <TaskTimeSection task={task.data} all />
      {byMember.length > 1 && (
        <PanelSection title={t('by-member', 'By member')} nested>
          <ul className="flex flex-col gap-1.5 px-2">
            {byMember.map((total) => (
              <MemberTotal key={total.memberId} {...total} />
            ))}
          </ul>
        </PanelSection>
      )}
    </div>
  );
};
