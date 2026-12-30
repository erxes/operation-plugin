import { IconX } from '@tabler/icons-react';
import { Alert, RecordNextStep, useFormat } from 'erxes-ui';
import { useAtom } from 'jotai';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MemberAvatar } from '~/components/MemberAvatar.tsx';
import { useMe } from '~/lib/me.ts';
import { memberName, useMember } from '~/lib/members.ts';
import { STATUS_TYPES, type Task } from '~/lib/types.ts';
import { TriageActions, TriageMoreItems } from './TriageButtons.tsx';
import { DuplicateForm } from './TriageDuplicate.tsx';
import { AcceptForm, DeclineForm } from './TriageForms.tsx';
import { isWaiting, type ReviewMode, reviewAtom, snoozedUntil } from './triageRecord.ts';

/** The form started for this request (Accept with a note, Decline, Duplicate), if allowed. */
const useReview = (task: Task) => {
  const me = useMe();
  const [review, setReview] = useAtom(reviewAtom);
  const mode = review?.id === task.id && isWaiting(task) ? review.mode : null;
  const allowed = mode === 'accept' ? me.can('triage.convert') : me.can('triage.update');

  return { form: allowed ? mode : null, done: () => setReview(null) };
};

/** Who asked and when; a request without a member came in from GitHub. */
const Requester = ({ task }: { task: Task }) => {
  const { t } = useTranslation('operation');
  const format = useFormat();
  const member = useMember(task.createdBy);
  const name = task.createdBy ? memberName(member) || '…' : t('from-github', 'GitHub');

  return (
    <span className="flex min-w-0 items-center gap-1.5 pt-1 text-xs font-normal text-muted-foreground">
      {task.createdBy && <MemberAvatar member={member} pending={!member} />}
      <span>
        {t('requested-by', 'Requested by {{name}}', { name })}
        <span aria-hidden> · </span>
        <time dateTime={task.createdAt.toISOString()} title={format.dateTime(task.createdAt)}>
          {format.relative(task.createdAt)}
        </time>
      </span>
    </span>
  );
};

/** The form one of the decisions started, in the card's place. */
const DecisionForm = ({ task, form, done }: { task: Task; form: ReviewMode; done: () => void }) => {
  if (form === 'accept') return <AcceptForm task={task} onDone={done} />;

  if (form === 'decline') return <DeclineForm task={task} onDone={done} />;

  return <DuplicateForm task={task} onDone={done} />;
};

/**
 * What a request waits for, above the task's fields: that it is in triage (or snoozed), who
 * asked, and its decision in one place; a declined request shows why.
 */
export const TriageCard = ({ task }: { task: Task }) => {
  const { t } = useTranslation('operation');
  const format = useFormat();
  const me = useMe();
  const { form, done } = useReview(task);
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

  if (form) return <DecisionForm task={task} form={form} done={done} />;

  return (
    <section aria-label={t('triage', 'Triage')}>
      <RecordNextStep
        tone="warning"
        text={
          <>
            {until
              ? t('snoozed-until', 'Snoozed until {{date}}', { date: format.dateTime(until) })
              : t('waiting-in-triage', 'Waiting in triage')}
            <Requester task={task} />
          </>
        }
        more={me.can('triage.update') && <TriageMoreItems task={task} />}
      >
        <TriageActions task={task} />
      </RecordNextStep>
    </section>
  );
};
