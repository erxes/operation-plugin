import { IconCheck } from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Button, Dialog, Input, Label, Textarea, toast } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { PriorityPicker, StatusPicker } from '../components/pickers.tsx';
import { paths } from '../layout/paths.ts';
import { useMutationHandlers } from '../lib/mutations.ts';
import { STATUS_TYPES, type Triage } from '../lib/types.ts';
import { orpc } from '../orpc.ts';

/** The team's first backlog status: where an accepted request starts unless picked. */
const useStartStatus = (teamId: string) => {
  const statuses = useQuery(orpc.statuses.list.queryOptions({ input: { teamId } }));

  return (statuses.data ?? [])
    .filter((status) => status.type === STATUS_TYPES.backlog)
    .toSorted((a, b) => a.order - b.order)[0]?.id;
};

/** A toast saying the request is a task now, with a button that opens it. */
const acceptedToast = (title: string, openLabel: string, open: () => void) =>
  toast({
    variant: 'success',
    title,
    action: (
      <Button size="sm" variant="outline" onClick={open}>
        {openLabel}
      </Button>
    ),
  });

/** Where the task starts and an optional first note. */
const AcceptFields = ({
  teamId,
  statusId,
  onStatusChange,
  reason,
  onReasonChange,
}: {
  teamId: string;
  statusId: string | undefined;
  onStatusChange: (id: string) => void;
  reason: string;
  onReasonChange: (reason: string) => void;
}) => {
  const { t } = useTranslation('operation');

  return (
    <>
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">{t('starts-in', 'Starts in')}</span>
        <StatusPicker
          variant="outline"
          teamId={teamId}
          value={statusId ?? ''}
          placeholder={t('status', 'Status')}
          onChange={onStatusChange}
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="accept-reason">{t('accept-note', 'Note (optional)')}</Label>
        <Textarea
          id="accept-reason"
          rows={3}
          value={reason}
          onChange={(event) => onReasonChange(event.target.value)}
          placeholder={t('accept-note-hint', 'Why it was accepted, for whoever picks it up')}
        />
      </div>
    </>
  );
};

/** Turns a request into a task; the toast opens it, `onDone` moves triage on. */
export const AcceptDialog = ({
  triage,
  open,
  onOpenChange,
  onDone,
}: {
  triage: Pick<Triage, 'id' | 'teamId'>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) => {
  const { t } = useTranslation('operation');
  const navigate = useNavigate();
  const fallback = useStartStatus(triage.teamId);
  const [picked, setPicked] = useState<string | null>(null);
  const statusId = picked ?? fallback;
  const [reason, setReason] = useState('');

  const accept = useMutation(
    orpc.triages.accept.mutationOptions(
      useMutationHandlers([orpc.triages.key(), orpc.tasks.key()]),
    ),
  );

  const submit = () =>
    accept.mutate(
      { id: triage.id, statusId, reason: reason.trim() || undefined },
      {
        onSuccess: (task) => {
          onOpenChange(false);
          setReason('');
          setPicked(null);
          onDone();
          acceptedToast(
            t('request-accepted', 'Accepted as a task'),
            t('open-task', 'Open task'),
            () => void navigate(paths.task(task.id)),
          );
        },
      },
    );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <Dialog.Content className="max-w-md">
        <Dialog.Header>
          <Dialog.Title>{t('accept-triage', 'Accept as a task')}</Dialog.Title>
          <Dialog.Description>
            {t(
              'accept-triage-hint',
              'The request becomes a task of this team and keeps its history.',
            )}
          </Dialog.Description>
        </Dialog.Header>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <AcceptFields
            teamId={triage.teamId}
            statusId={statusId}
            onStatusChange={setPicked}
            reason={reason}
            onReasonChange={setReason}
          />
          <Dialog.Footer>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              {t('cancel', 'Cancel')}
            </Button>
            <Button type="submit" disabled={!statusId || accept.isPending}>
              <IconCheck />
              {t('accept', 'Accept')}
            </Button>
          </Dialog.Footer>
        </form>
      </Dialog.Content>
    </Dialog>
  );
};

/** A new request; `onCreated` gets its id so the page can open it. */
export const TriageCreateDialog = ({
  teamId,
  open,
  onOpenChange,
  onCreated,
}: {
  teamId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (id: string) => void;
}) => {
  const { t } = useTranslation('operation');
  const [name, setName] = useState('');
  const [priority, setPriority] = useState(0);

  const create = useMutation(
    orpc.triages.create.mutationOptions(useMutationHandlers([orpc.triages.key()])),
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <Dialog.Content className="max-w-md">
        <Dialog.Header>
          <Dialog.Title>{t('new-request', 'New request')}</Dialog.Title>
          <Dialog.Description>
            {t('new-request-hint', 'The team reviews it in triage before it becomes a task.')}
          </Dialog.Description>
        </Dialog.Header>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();

            if (!name.trim()) return;
            create.mutate(
              { teamId, name: name.trim(), priority },
              {
                onSuccess: (triage) => {
                  toast({ title: t('request-sent', 'Request sent to triage') });
                  setName('');
                  setPriority(0);
                  onOpenChange(false);
                  onCreated(triage.id);
                },
              },
            );
          }}
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor="triage-name">{t('name', 'Name')}</Label>
            <Input
              id="triage-name"
              required
              maxLength={500}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <PriorityPicker
            variant="outline"
            className="self-start"
            value={priority}
            onChange={(next) => setPriority(next ?? 0)}
          />
          <Dialog.Footer>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              {t('cancel', 'Cancel')}
            </Button>
            <Button type="submit" disabled={!name.trim() || create.isPending}>
              {t('submit-request', 'Submit request')}
            </Button>
          </Dialog.Footer>
        </form>
      </Dialog.Content>
    </Dialog>
  );
};
