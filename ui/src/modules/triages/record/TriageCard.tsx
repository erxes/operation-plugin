import { IconAlarmSnooze, IconInbox, IconX } from '@tabler/icons-react';
import { Alert, useFormat } from 'erxes-ui';
import { useAtom } from 'jotai';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MemberAvatar } from '~/components/MemberAvatar.tsx';
import { useMe } from '~/lib/me.ts';
import { memberName, useMember } from '~/lib/members.ts';
import { STATUS_TYPES, type Task } from '~/lib/types.ts';
import { TriageActions } from './TriageButtons.tsx';
import { DuplicateForm } from './TriageDuplicate.tsx';
import { AcceptForm, DeclineForm } from './TriageForms.tsx';
import { isWaiting, reviewAtom, snoozedUntil } from './triageRecord.ts';

/** The form started for this request (Accept with a note, Decline, Duplicate), if allowed. */
const useReview = (task: Task) => {
  const me = useMe();
  const [review, setReview] = useAtom(reviewAtom);
  const mode = review?.id === task.id && isWaiting(task) ? review.mode : null;
  const allowed = mode === 'accept' ? me.can('triage.convert') : me.can('triage.update');

  return { form: allowed ? mode : null, done: () => setReview(null) };
};

/** The card's decision: its buttons, or the form one of them started. */
const Decision = ({ task }: { task: Task }) => {
  const { form, done } = useReview(task);

  if (form === 'accept') return <AcceptForm task={task} onDone={done} />;

  if (form === 'decline') return <DeclineForm task={task} onDone={done} />;

  if (form === 'duplicate') return <DuplicateForm task={task} onDone={done} />;

  return <TriageActions task={task} />;
};

/** Who asked and when; a request without a member came in from GitHub. */
const Requester = ({ task }: { task: Task }) => {
  const { t } = useTranslation('operation');
  const format = useFormat();
  const member = useMember(task.createdBy);
  const name = task.createdBy ? memberName(member) || '…' : t('from-github', 'GitHub');

  return (
    <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
      {task.createdBy && <MemberAvatar member={member} pending={!member} />}
      <span className="truncate">
        {t('requested-by', 'Requested by {{name}}', { name })}
        <span aria-hidden> · </span>
        <time dateTime={task.createdAt.toISOString()} title={format.dateTime(task.createdAt)}>
          {format.relative(task.createdAt)}
        </time>
      </span>
    </p>
  );
};

/**
 * The top of a request's Detail tab: waiting in triage (or snoozed), who asked, and its decision
 * in one place; a declined request shows why.
 */
export const TriageCard = ({ task }: { task: Task }) => {
  const { t } = useTranslation('operation');
  const format = useFormat();
  // When the panel opened: a request that wakes while it is open shows as awake on the next one.
  const [openedAt] = useState(Date.now);
  const until = snoozedUntil(task, openedAt);

  if (task.declineReason && task.statusType === STATUS_TYPES.cancelled) {
    return (
      <Alert variant="warning">
        <IconX />
        <Alert.Title>{t('declined', 'Declined')}</Alert.Title>
        <Alert.Description>{task.declineReason}</Alert.Description>
      </Alert>
    );
  }

  if (!isWaiting(task)) return null;

  const Icon = until ? IconAlarmSnooze : IconInbox;

  return (
    <section
      aria-label={t('triage', 'Triage')}
      className="flex flex-col gap-3 rounded-lg border bg-muted/40 p-3"
    >
      <div className="flex items-start gap-2">
        <Icon className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h3 className="text-sm font-medium">
            {until
              ? t('snoozed-until', 'Snoozed until {{date}}', { date: format.dateTime(until) })
              : t('waiting-in-triage', 'Waiting in triage')}
          </h3>
          <Requester task={task} />
        </div>
      </div>
      <Decision task={task} />
    </section>
  );
};
