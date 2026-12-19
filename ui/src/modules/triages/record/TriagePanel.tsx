import { IconCircleCheck, IconCopy, IconCopyCheck, IconLink, IconX } from '@tabler/icons-react';
import {
  Button,
  Command,
  Skeleton,
  TextField,
  type TRecordSlotProps,
  useRecordPanel,
} from 'erxes-ui';
import { useSetAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import { RecordMenu } from '~/components/RecordMenu.tsx';
import { linkTo, useClipboard } from '~/lib/clipboard.ts';
import { taskRef } from '~/lib/format.ts';
import { useMe } from '~/lib/me.ts';
import { SnoozeItems } from './TriageSnooze.tsx';
import {
  DECLINED,
  type ReviewMode,
  reviewAtom,
  triagePath,
  useTriage,
  useTriageSave,
} from './triageRecord.ts';

/** The panel header's title: the request's name, renamed in place. */
export const TriageTitle = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const { triage } = useTriage(contentId);
  const { save } = useTriageSave(contentId);

  if (!triage) return <Skeleton className="h-4 w-32" />;

  if (!me.can('triage.update')) return <span className="truncate">{triage.name}</span>;

  return (
    <TextField
      scope={`operation-triage.${triage.id}.name`}
      value={triage.name}
      placeholder={t('name', 'Name')}
      variant="title"
      onSave={(next) => {
        if (next.trim() && next.trim() !== triage.name) save({ name: next.trim() });
      }}
    />
  );
};

/** The header's actions: Accept and Decline (their forms open on Detail), then copy link or ID. */
export const TriageActions = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const clipboard = useClipboard();
  const setReview = useSetAtom(reviewAtom);
  const panel = useRecordPanel();
  const { triage, team } = useTriage(contentId);

  if (!triage || !team) return null;

  const review = (mode: ReviewMode) => () => {
    setReview({ id: triage.id, mode });
    panel?.setTab('detail');
  };

  const canAccept = me.can('triage.convert');
  const canDecline = triage.status !== DECLINED && me.can('triage.update');

  return (
    <div className="flex items-center gap-1">
      {canAccept && (
        <Button size="sm" className="h-7" onClick={review('accept')}>
          <IconCircleCheck />
          {t('accept', 'Accept')}
        </Button>
      )}
      {canDecline && (
        <Button
          size="sm"
          variant="ghost"
          className="h-7"
          title={t('decline-request', 'Decline request')}
          onClick={review('decline')}
        >
          <IconX />
          {t('decline', 'Decline')}
        </Button>
      )}
      <RecordMenu label={t('request-actions', 'Request actions')}>
        {(run) => (
          <>
            {canDecline && (
              <>
                <Command.Item onSelect={run(review('duplicate'))}>
                  <IconCopyCheck />
                  {t('mark-duplicate', 'Mark as duplicate')}
                </Command.Item>
                <SnoozeItems triage={triage} run={run} />
              </>
            )}
            <Command.Item onSelect={run(() => void clipboard(linkTo(triagePath(triage.id))))}>
              <IconLink />
              {t('copy-link', 'Copy link')}
            </Command.Item>
            <Command.Item onSelect={run(() => void clipboard(taskRef(team.key, triage.number)))}>
              <IconCopy />
              {t('copy-id', 'Copy ID')}
            </Command.Item>
          </>
        )}
      </RecordMenu>
    </div>
  );
};
