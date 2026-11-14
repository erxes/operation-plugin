import { IconCheck } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Button, Dialog, Input, Label, Select, Textarea } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { PriorityPicker } from '../components/pickers.tsx';
import { paths } from '../layout/paths.ts';
import { useMutationHandlers } from '../lib/mutations.ts';
import { STATUS_TYPE_LABELS, STATUS_TYPES, type Triage } from '../lib/types.ts';
import { orpc } from '../orpc.ts';

/** Where an accepted request starts: backlog, todo or in progress. */
const StartStatusSelect = ({
  value,
  onChange,
}: {
  value: number;
  onChange: (statusType: number) => void;
}) => {
  const { t } = useTranslation('operation');

  return (
    <Select value={String(value)} onValueChange={(next) => onChange(Number(next))}>
      <Select.Trigger id="accept-status" className="h-8">
        <Select.Value />
      </Select.Trigger>
      <Select.Content>
        {[STATUS_TYPES.backlog, STATUS_TYPES.unstarted, STATUS_TYPES.started].map((type) => {
          const [key, english] = STATUS_TYPE_LABELS[type] ?? ['', ''];

          return (
            <Select.Item key={type} value={String(type)}>
              {t(key, english)}
            </Select.Item>
          );
        })}
      </Select.Content>
    </Select>
  );
};

/** Turns a request into a task and opens it. */
export const AcceptDialog = ({
  triage,
  open,
  onOpenChange,
}: {
  triage: Triage;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) => {
  const { t } = useTranslation('operation');
  const navigate = useNavigate();
  const [statusType, setStatusType] = useState<number>(STATUS_TYPES.backlog);
  const [reason, setReason] = useState('');

  const accept = useMutation(
    orpc.triages.accept.mutationOptions(
      useMutationHandlers([orpc.triages.key(), orpc.tasks.key()]),
    ),
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <Dialog.Content className="max-w-md">
        <Dialog.Header>
          <Dialog.Title>{t('accept-triage', 'Accept as a task')}</Dialog.Title>
          <Dialog.Description>
            {t(
              'accept-triage-hint',
              'The request becomes a task of this team, with the same number history.',
            )}
          </Dialog.Description>
        </Dialog.Header>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            accept.mutate(
              { id: triage.id, statusType, reason: reason.trim() || undefined },
              {
                onSuccess: (task) => {
                  onOpenChange(false);
                  void navigate(paths.task(task.id));
                },
              },
            );
          }}
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor="accept-status">{t('starts-in', 'Starts in')}</Label>
            <StartStatusSelect value={statusType} onChange={setStatusType} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="accept-reason">{t('accept-note', 'Note (optional)')}</Label>
            <Textarea
              id="accept-reason"
              rows={3}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder={t('accept-note-hint', 'Why it was accepted, for whoever picks it up')}
            />
          </div>
          <Dialog.Footer>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              {t('cancel', 'Cancel')}
            </Button>
            <Button type="submit" disabled={accept.isPending}>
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
