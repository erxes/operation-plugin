import { IconX } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Button, Dialog, Label, Textarea, toast } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutationHandlers } from '../lib/mutations.ts';
import type { Triage } from '../lib/types.ts';
import { orpc } from '../orpc.ts';

/** Declines a request with the reason the requester sees on it. */
export const DeclineDialog = ({
  triage,
  open,
  onOpenChange,
  onDone,
}: {
  triage: Pick<Triage, 'id' | 'name'>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) => {
  const { t } = useTranslation('operation');
  const [reason, setReason] = useState('');

  const decline = useMutation(
    orpc.triages.decline.mutationOptions(
      useMutationHandlers([orpc.triages.key(), orpc.activities.key()], () => {
        toast({ title: t('request-declined', 'Request declined') });
        setReason('');
        onOpenChange(false);
        onDone();
      }),
    ),
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <Dialog.Content className="max-w-md">
        <Dialog.Header>
          <Dialog.Title>{t('decline-request', 'Decline request')}</Dialog.Title>
          <Dialog.Description>
            {t('decline-request-hint', '{{name}} stays under “Show declined”, with your reason.', {
              name: triage.name,
            })}
          </Dialog.Description>
        </Dialog.Header>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();

            if (reason.trim()) decline.mutate({ id: triage.id, reason: reason.trim() });
          }}
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor="decline-reason">{t('reason', 'Reason')}</Label>
            <Textarea
              id="decline-reason"
              rows={3}
              required
              maxLength={2000}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder={t('decline-reason-hint', 'Duplicate of WEB-12, out of scope…')}
            />
          </div>
          <Dialog.Footer>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              {t('cancel', 'Cancel')}
            </Button>
            <Button
              type="submit"
              variant="destructive"
              disabled={!reason.trim() || decline.isPending}
            >
              <IconX />
              {t('decline', 'Decline')}
            </Button>
          </Dialog.Footer>
        </form>
      </Dialog.Content>
    </Dialog>
  );
};
