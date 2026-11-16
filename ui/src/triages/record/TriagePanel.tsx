import { IconCircleCheck, IconCopy, IconLink, IconX } from '@tabler/icons-react';
import { Command, Skeleton, TextField, type TRecordSlotProps, useRecordPanel } from 'erxes-ui';
import { useSetAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import { RecordMenu } from '../../components/RecordMenu.tsx';
import { linkTo, useClipboard } from '../../lib/clipboard.ts';
import { taskRef } from '../../lib/format.ts';
import { useMe } from '../../lib/me.ts';
import { DECLINED, reviewAtom, triagePath, useTriage, useTriageSave } from './triageRecord.ts';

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

/** The header's menu: copy the link or the ID, accept or decline (their forms open on Detail). */
export const TriageActions = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const clipboard = useClipboard();
  const setReview = useSetAtom(reviewAtom);
  const panel = useRecordPanel();
  const { triage, team } = useTriage(contentId);

  if (!triage || !team) return null;

  const review = (mode: 'accept' | 'decline') => () => {
    setReview({ id: triage.id, mode });
    panel?.setTab('detail');
  };

  return (
    <RecordMenu label={t('request-actions', 'Request actions')}>
      {(run) => (
        <>
          <Command.Item onSelect={run(() => void clipboard(linkTo(triagePath(triage.id))))}>
            <IconLink />
            {t('copy-link', 'Copy link')}
          </Command.Item>
          <Command.Item onSelect={run(() => void clipboard(taskRef(team.name, triage.number)))}>
            <IconCopy />
            {t('copy-id', 'Copy ID')}
          </Command.Item>
          {me.can('triage.convert') && (
            <Command.Item onSelect={run(review('accept'))}>
              <IconCircleCheck />
              {t('accept-triage', 'Accept as a task')}
            </Command.Item>
          )}
          {triage.status !== DECLINED && me.can('triage.update') && (
            <Command.Item onSelect={run(review('decline'))}>
              <IconX />
              {t('decline-request', 'Decline request')}
            </Command.Item>
          )}
        </>
      )}
    </RecordMenu>
  );
};
