import {
  IconAlarmSnooze,
  IconBriefcase,
  IconCircleCheck,
  IconInbox,
  IconMessage,
  IconRefresh,
  IconUser,
  IconX,
} from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Alert, PanelFormRow, Textarea, toast, useFormat } from 'erxes-ui';
import { useAtom } from 'jotai';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MemberPicker } from '~/components/MemberPicker.tsx';
import { CyclePicker, ProjectPicker, StatusPicker } from '~/components/pickers.tsx';
import { useMe } from '~/lib/me.ts';
import { useMutationHandlers } from '~/lib/mutations.ts';
import { STATUS_TYPES, type Task } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { ReviewForm } from './ReviewForm.tsx';
import { DuplicateForm } from './TriageDuplicate.tsx';
import { isWaiting, reviewAtom, snoozedUntil } from './triageRecord.ts';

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
  task,
  placement,
  onChange,
}: {
  task: Task;
  placement: Placement;
  onChange: (placement: Placement) => void;
}) => {
  const { t } = useTranslation('operation');
  const { data: team } = useQuery(orpc.teams.get.queryOptions({ input: { id: task.teamId } }));

  return (
    <>
      <PanelFormRow label={t('assignee', 'Assignee')} icon={IconUser}>
        <MemberPicker
          variant="outline"
          className="w-full"
          teamIds={[task.teamId]}
          value={placement.assigneeId}
          onChange={(assigneeId) => onChange({ ...placement, assigneeId })}
        />
      </PanelFormRow>
      <PanelFormRow label={t('project', 'Project')} icon={IconBriefcase}>
        <ProjectPicker
          variant="outline"
          className="w-full"
          teamId={task.teamId}
          value={placement.projectId}
          onChange={(projectId) => onChange({ ...placement, projectId })}
        />
      </PanelFormRow>
      {team?.cycleEnabled && (
        <PanelFormRow label={t('cycle', 'Cycle')} icon={IconRefresh}>
          <CyclePicker
            variant="outline"
            className="w-full"
            teamId={task.teamId}
            value={placement.cycleId}
            onChange={(cycleId) => onChange({ ...placement, cycleId })}
          />
        </PanelFormRow>
      )}
    </>
  );
};

/** Accept: the request moves on from triage, keeping its number, to a status the team picks. */
const AcceptForm = ({ task, onDone }: { task: Task; onDone: () => void }) => {
  const { t } = useTranslation('operation');
  const fallback = useStartStatus(task.teamId);
  const [picked, setPicked] = useState<string | null>(null);
  const statusId = picked ?? fallback;
  const [note, setNote] = useState('');
  const [placement, setPlacement] = useState<Placement>(NO_PLACEMENT);

  const accept = useMutation(
    orpc.tasks.accept.mutationOptions(
      useMutationHandlers([orpc.tasks.key(), orpc.projects.key(), orpc.cycles.key()], () => {
        toast({ variant: 'success', title: t('request-accepted', 'Request accepted') });
        onDone();
      }),
    ),
  );

  return (
    <ReviewForm
      title={t('accept-request', 'Accept request')}
      saveLabel={t('accept', 'Accept')}
      saving={accept.isPending}
      onCancel={onDone}
      onSubmit={() =>
        accept.mutate({ id: task.id, statusId, reason: note.trim() || undefined, ...placement })
      }
    >
      <PanelFormRow label={t('moves-to', 'Moves to')} icon={IconCircleCheck} required>
        <StatusPicker
          variant="outline"
          className="w-full"
          teamId={task.teamId}
          value={statusId ?? ''}
          placeholder={t('status', 'Status')}
          onChange={setPicked}
        />
      </PanelFormRow>
      <PlacementRows task={task} placement={placement} onChange={setPlacement} />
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

/** Decline: the request is cancelled, with the reason its requester sees. */
const DeclineForm = ({ task, onDone }: { task: Task; onDone: () => void }) => {
  const { t } = useTranslation('operation');
  const [reason, setReason] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const decline = useMutation(
    orpc.tasks.decline.mutationOptions(
      useMutationHandlers([orpc.tasks.key()], () => {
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

        if (reason.trim()) decline.mutate({ id: task.id, reason: reason.trim() });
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
const useReview = (task: Task) => {
  const me = useMe();
  const [review, setReview] = useAtom(reviewAtom);
  const mode = review?.id === task.id && isWaiting(task) ? review.mode : null;
  const allowed = mode === 'accept' ? me.can('triage.convert') : me.can('triage.update');

  return {
    form: allowed ? mode : null,
    done: () => setReview(null),
  };
};

/** The started Accept or Decline form in place of the Detail tab's rows (`children`). */
export const TriageReview = ({ task, children }: { task: Task; children: ReactNode }) => {
  const { form, done } = useReview(task);

  if (form === 'accept') return <AcceptForm task={task} onDone={done} />;

  if (form === 'decline') return <DeclineForm task={task} onDone={done} />;

  if (form === 'duplicate') return <DuplicateForm task={task} onDone={done} />;

  return <>{children}</>;
};

/** The top of a task's Detail tab: waiting in triage (and until when it sleeps), or declined. */
export const TriageReviewBar = ({ task }: { task: Task }) => {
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

  return (
    <Alert>
      {until ? <IconAlarmSnooze /> : <IconInbox />}
      <Alert.Title>
        {until
          ? t('snoozed-until', 'Snoozed until {{date}}', { date: format.dateTime(until) })
          : t('waiting-in-triage', 'Waiting in triage')}
      </Alert.Title>
      <Alert.Description>
        {until
          ? t('snoozed-hint', 'It is out of the inbox until then, and comes back by itself.')
          : t('waiting-hint', 'Accept it to move it on with its number, or decline it.')}
      </Alert.Description>
    </Alert>
  );
};
