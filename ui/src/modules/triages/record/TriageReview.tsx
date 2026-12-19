import {
  IconAlarmSnooze,
  IconBriefcase,
  IconCircleCheck,
  IconMessage,
  IconRefresh,
  IconUser,
  IconX,
} from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Alert, PanelFormRow, Textarea, toast, useFormat, useRecordPanel } from 'erxes-ui';
import { useAtom } from 'jotai';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MemberPicker } from '~/components/MemberPicker.tsx';
import { CyclePicker, ProjectPicker, StatusPicker } from '~/components/pickers.tsx';
import { useMe } from '~/lib/me.ts';
import { useMutationHandlers } from '~/lib/mutations.ts';
import { STATUS_TYPES, type Triage } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { TASK_TYPE } from '@/tasks/record/taskRecord.ts';
import { ReviewForm } from './ReviewForm.tsx';
import { DuplicateForm } from './TriageDuplicate.tsx';
import { DECLINED, markAccepted, reviewAtom, snoozedUntil } from './triageRecord.ts';

/** The team's first backlog status: where an accepted request starts unless picked. */
const useStartStatus = (teamId: string) => {
  const statuses = useQuery(orpc.statuses.list.queryOptions({ input: { teamId } }));

  return (statuses.data ?? [])
    .filter((status) => status.type === STATUS_TYPES.backlog)
    .toSorted((a, b) => a.order - b.order)[0]?.id;
};

type Placement = { assigneeId: string | null; projectId: string | null; cycleId: string | null };

const NO_PLACEMENT: Placement = { assigneeId: null, projectId: null, cycleId: null };

/** Who takes the accepted task and where it goes; a cycle only for a team that uses them. */
const PlacementRows = ({
  triage,
  placement,
  onChange,
}: {
  triage: Triage;
  placement: Placement;
  onChange: (placement: Placement) => void;
}) => {
  const { t } = useTranslation('operation');
  const { data: team } = useQuery(orpc.teams.get.queryOptions({ input: { id: triage.teamId } }));

  return (
    <>
      <PanelFormRow label={t('assignee', 'Assignee')} icon={IconUser}>
        <MemberPicker
          variant="outline"
          className="w-full"
          teamIds={[triage.teamId]}
          value={placement.assigneeId}
          onChange={(assigneeId) => onChange({ ...placement, assigneeId })}
        />
      </PanelFormRow>
      <PanelFormRow label={t('project', 'Project')} icon={IconBriefcase}>
        <ProjectPicker
          variant="outline"
          className="w-full"
          teamId={triage.teamId}
          value={placement.projectId}
          onChange={(projectId) => onChange({ ...placement, projectId })}
        />
      </PanelFormRow>
      {team?.cycleEnabled && (
        <PanelFormRow label={t('cycle', 'Cycle')} icon={IconRefresh}>
          <CyclePicker
            variant="outline"
            className="w-full"
            teamId={triage.teamId}
            value={placement.cycleId}
            onChange={(cycleId) => onChange({ ...placement, cycleId })}
          />
        </PanelFormRow>
      )}
    </>
  );
};

/** Accept: the request becomes a task of the team, with its history, in the request's place. */
const AcceptForm = ({ triage, onDone }: { triage: Triage; onDone: () => void }) => {
  const { t } = useTranslation('operation');
  const panel = useRecordPanel();
  const fallback = useStartStatus(triage.teamId);
  const [picked, setPicked] = useState<string | null>(null);
  const statusId = picked ?? fallback;
  const [note, setNote] = useState('');
  const [placement, setPlacement] = useState<Placement>(NO_PLACEMENT);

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
      onSubmit={() => {
        // Before sending: the live signal of the accept can arrive before its answer, and must
        // not refetch the request it removed.
        const undo = markAccepted(triage.id);

        accept.mutate(
          {
            id: triage.id,
            statusId,
            reason: note.trim() || undefined,
            ...placement,
          },
          {
            onSuccess: (task) => {
              toast({ variant: 'success', title: t('request-accepted', 'Accepted as a task') });
              onDone();
              panel?.replace({ contentType: TASK_TYPE, contentId: task.id });
            },
            onError: undo,
          },
        );
      }}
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
      <PlacementRows triage={triage} placement={placement} onChange={setPlacement} />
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
      : mode !== null && triage.status !== DECLINED && me.can('triage.update');

  return {
    form: allowed ? mode : null,
    done: () => setReview(null),
  };
};

/** The started Accept or Decline form in place of the Detail tab's rows (`children`). */
export const TriageReview = ({ triage, children }: { triage: Triage; children: ReactNode }) => {
  const { form, done } = useReview(triage);

  if (form === 'accept') return <AcceptForm triage={triage} onDone={done} />;

  if (form === 'decline') return <DeclineForm triage={triage} onDone={done} />;

  if (form === 'duplicate') return <DuplicateForm triage={triage} onDone={done} />;

  return <>{children}</>;
};

/** The top of a request's Detail tab: why it was declined. Accept and Decline sit in the header. */
export const TriageReviewBar = ({ triage }: { triage: Triage }) => {
  const { t } = useTranslation('operation');
  const format = useFormat();
  // When the panel opened: a request that wakes while it is open shows as awake on the next one.
  const [openedAt] = useState(Date.now);
  const until = snoozedUntil(triage, openedAt);

  if (triage.status === DECLINED) {
    return (
      <Alert variant="warning">
        <IconX />
        <Alert.Title>{t('declined', 'Declined')}</Alert.Title>
        <Alert.Description>
          {triage.declineReason || t('no-reason', 'No reason was given.')}
        </Alert.Description>
      </Alert>
    );
  }

  if (!until) return null;

  return (
    <Alert>
      <IconAlarmSnooze />
      <Alert.Title>
        {t('snoozed-until', 'Snoozed until {{date}}', { date: format.dateTime(until) })}
      </Alert.Title>
      <Alert.Description>
        {t('snoozed-hint', 'It is out of the inbox until then, and comes back by itself.')}
      </Alert.Description>
    </Alert>
  );
};
