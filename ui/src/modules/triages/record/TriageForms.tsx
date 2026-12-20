import { IconCircleCheck, IconMessage, IconX } from '@tabler/icons-react';
import { PanelFormRow, Textarea } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StatusPicker } from '~/components/pickers.tsx';
import type { Task } from '~/lib/types.ts';
import { InlineForm } from '~/components/InlineForm.tsx';
import { useTriageDecisions } from './useTriageDecisions.ts';

/**
 * Accept with a note: the status it moves to and why, for whoever picks it up. Its assignee,
 * project and cycle are the request's own fields, set under the card before accepting.
 */
export const AcceptForm = ({ task, onDone }: { task: Task; onDone: () => void }) => {
  const { t } = useTranslation('operation');
  const { accept, startStatusId } = useTriageDecisions(task);
  const [picked, setPicked] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const statusId = picked ?? startStatusId;

  return (
    <InlineForm
      title={t('accept-request', 'Accept request')}
      saveLabel={t('accept', 'Accept')}
      saving={accept.isPending}
      onCancel={onDone}
      onSubmit={() =>
        accept.mutate(
          { id: task.id, statusId, reason: note.trim() || undefined },
          { onSuccess: onDone },
        )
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
    </InlineForm>
  );
};

/** Decline: the request is cancelled, with the reason its requester sees. */
export const DeclineForm = ({ task, onDone }: { task: Task; onDone: () => void }) => {
  const { t } = useTranslation('operation');
  const { decline } = useTriageDecisions(task);
  const [reason, setReason] = useState('');
  const [submitted, setSubmitted] = useState(false);

  return (
    <InlineForm
      title={t('decline-request', 'Decline request')}
      saveLabel={t('decline', 'Decline')}
      saving={decline.isPending}
      destructive
      onCancel={onDone}
      onSubmit={() => {
        setSubmitted(true);

        if (reason.trim()) {
          decline.mutate({ id: task.id, reason: reason.trim() }, { onSuccess: onDone });
        }
      }}
    >
      <PanelFormRow
        label={t('reason', 'Reason')}
        icon={IconX}
        required
        htmlFor="operation-decline-reason"
        error={submitted && !reason.trim() ? t('reason-needed', 'A reason is needed') : undefined}
        hint={t('decline-reason-shown', 'Its requester sees this')}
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
    </InlineForm>
  );
};
