import { IconCircleCheck, IconMessage, IconX } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  Button,
  PanelFormLayout,
  PanelFormRow,
  Textarea,
  toast,
  useRecordPanel,
} from 'erxes-ui';
import { useAtom } from 'jotai';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StatusPicker } from '~/components/pickers.tsx';
import { useMe } from '~/lib/me.ts';
import { useMutationHandlers } from '~/lib/mutations.ts';
import { STATUS_TYPES, type Triage } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { TASK_TYPE } from '@/tasks/record/taskRecord.ts';
import { DECLINED, reviewAtom } from './triageRecord.ts';

/** The team's first backlog status: where an accepted request starts unless picked. */
const useStartStatus = (teamId: string) => {
  const statuses = useQuery(orpc.statuses.list.queryOptions({ input: { teamId } }));

  return (statuses.data ?? [])
    .filter((status) => status.type === STATUS_TYPES.backlog)
    .toSorted((a, b) => a.order - b.order)[0]?.id;
};

/** A review form's frame: its rows, then Cancel and the action. */
const ReviewForm = ({
  title,
  saveLabel,
  saving,
  onSubmit,
  onCancel,
  children,
}: {
  title: string;
  saveLabel: string;
  saving: boolean;
  onSubmit: () => void;
  onCancel: () => void;
  children: ReactNode;
}) => (
  <form
    noValidate
    className="flex min-h-0 w-full flex-1 flex-col"
    onSubmit={(event) => {
      event.preventDefault();
      onSubmit();
    }}
  >
    <PanelFormLayout onCancel={onCancel} saving={saving} saveLabel={saveLabel}>
      <h2 className="pb-2 text-sm font-medium">{title}</h2>
      {children}
    </PanelFormLayout>
  </form>
);

/** Accept: the request becomes a task of the team, with its history, in the request's place. */
const AcceptForm = ({ triage, onDone }: { triage: Triage; onDone: () => void }) => {
  const { t } = useTranslation('operation');
  const panel = useRecordPanel();
  const fallback = useStartStatus(triage.teamId);
  const [picked, setPicked] = useState<string | null>(null);
  const statusId = picked ?? fallback;
  const [note, setNote] = useState('');
  const queryClient = useQueryClient();

  // The lists, not the request: it is gone, so asking for it again would answer 404.
  const accept = useMutation(
    orpc.triages.accept.mutationOptions(
      useMutationHandlers([orpc.triages.list.key(), orpc.tasks.key()]),
    ),
  );

  return (
    <ReviewForm
      title={t('accept-triage', 'Accept as a task')}
      saveLabel={t('accept', 'Accept')}
      saving={accept.isPending}
      onCancel={onDone}
      onSubmit={() =>
        accept.mutate(
          { id: triage.id, statusId, reason: note.trim() || undefined },
          {
            onSuccess: (task) => {
              toast({ variant: 'success', title: t('request-accepted', 'Accepted as a task') });
              onDone();
              panel?.replace({ contentType: TASK_TYPE, contentId: task.id });
              queryClient.removeQueries({
                queryKey: orpc.triages.get.key({ input: { id: task.id } }),
              });
            },
          },
        )
      }
    >
      <PanelFormRow label={t('starts-in', 'Starts in')} icon={IconCircleCheck} required>
        <StatusPicker
          variant="outline"
          className="w-full"
          teamId={triage.teamId}
          value={statusId ?? ''}
          placeholder={t('status', 'Status')}
          onChange={setPicked}
        />
      </PanelFormRow>
      <PanelFormRow
        label={t('accept-note', 'Note')}
        icon={IconMessage}
        htmlFor="operation-accept-note"
        hint={t('accept-note-hint', 'Why it was accepted, for whoever picks it up')}
      >
        <Textarea
          id="operation-accept-note"
          rows={3}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </PanelFormRow>
    </ReviewForm>
  );
};

/** Decline: the request stays under "Show declined", with the reason its requester sees. */
const DeclineForm = ({ triage, onDone }: { triage: Triage; onDone: () => void }) => {
  const { t } = useTranslation('operation');
  const [reason, setReason] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const decline = useMutation(
    orpc.triages.decline.mutationOptions(
      useMutationHandlers([orpc.triages.key()], () => {
        toast({ title: t('request-declined', 'Request declined') });
        onDone();
      }),
    ),
  );

  return (
    <ReviewForm
      title={t('decline-request', 'Decline request')}
      saveLabel={t('decline', 'Decline')}
      saving={decline.isPending}
      onCancel={onDone}
      onSubmit={() => {
        setSubmitted(true);

        if (reason.trim()) decline.mutate({ id: triage.id, reason: reason.trim() });
      }}
    >
      <PanelFormRow
        label={t('reason', 'Reason')}
        icon={IconX}
        required
        htmlFor="operation-decline-reason"
        error={submitted && !reason.trim() ? t('reason-needed', 'A reason is needed') : undefined}
      >
        <Textarea
          id="operation-decline-reason"
          rows={3}
          maxLength={2000}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder={t('decline-reason-hint', 'Duplicate of WEB-12, out of scope…')}
        />
      </PanelFormRow>
    </ReviewForm>
  );
};

/** The Accept or Decline form started for this request, if the member may use it. */
const useReview = (triage: Triage) => {
  const me = useMe();
  const [review, setReview] = useAtom(reviewAtom);
  const mode = review?.id === triage.id ? review.mode : null;

  const allowed =
    mode === 'accept'
      ? me.can('triage.convert')
      : mode === 'decline' && triage.status !== DECLINED && me.can('triage.update');

  return {
    form: allowed ? mode : null,
    start: (next: 'accept' | 'decline') => setReview({ id: triage.id, mode: next }),
    done: () => setReview(null),
  };
};

/** The started Accept or Decline form in place of the Detail tab's rows (`children`). */
export const TriageReview = ({ triage, children }: { triage: Triage; children: ReactNode }) => {
  const { form, done } = useReview(triage);

  if (form === 'accept') return <AcceptForm triage={triage} onDone={done} />;

  if (form === 'decline') return <DeclineForm triage={triage} onDone={done} />;

  return <>{children}</>;
};

/** The top of a request's Detail tab: why it was declined, then Accept and Decline. */
export const TriageReviewBar = ({ triage }: { triage: Triage }) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const { start } = useReview(triage);
  const declined = triage.status === DECLINED;

  return (
    <>
      {declined && (
        <Alert variant="warning">
          <IconX />
          <Alert.Title>{t('declined', 'Declined')}</Alert.Title>
          <Alert.Description>
            {triage.declineReason || t('no-reason', 'No reason was given.')}
          </Alert.Description>
        </Alert>
      )}
      <div className="flex flex-wrap gap-2">
        {me.can('triage.convert') && (
          <Button size="sm" onClick={() => start('accept')}>
            <IconCircleCheck />
            {t('accept', 'Accept')}
          </Button>
        )}
        {!declined && me.can('triage.update') && (
          <Button size="sm" variant="outline" onClick={() => start('decline')}>
            <IconX />
            {t('decline', 'Decline')}
          </Button>
        )}
      </div>
    </>
  );
};
