import { IconCircleCheck, IconCopyCheck, IconX } from '@tabler/icons-react';
import { Button, Command, useRecordPanel } from 'erxes-ui';
import { useSetAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import { useMe } from '~/lib/me.ts';
import type { Task } from '~/lib/types.ts';
import { SnoozeItems } from './TriageSnooze.tsx';
import { type ReviewMode, reviewAtom } from './triageRecord.ts';

// A task waiting in triage: Accept and Decline in its panel's header, Mark as duplicate and
// Snooze in its menu. Their forms open on the Detail tab (`TriageReview.tsx`).

/** Starts `mode`'s form on the Detail tab. */
const useStartReview = (task: Task) => {
  const setReview = useSetAtom(reviewAtom);
  const panel = useRecordPanel();

  return (mode: ReviewMode) => () => {
    setReview({ id: task.id, mode });
    panel?.setTab('detail');
  };
};

export const TriageButtons = ({ task }: { task: Task }) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const review = useStartReview(task);

  return (
    <>
      {me.can('triage.convert') && (
        <Button size="sm" className="h-7" onClick={review('accept')}>
          <IconCircleCheck />
          {t('accept', 'Accept')}
        </Button>
      )}
      {me.can('triage.update') && (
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
    </>
  );
};

export const TriageMenuItems = ({
  task,
  run,
}: {
  task: Task;
  run: (action: () => void) => () => void;
}) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const review = useStartReview(task);

  if (!me.can('triage.update')) return null;

  return (
    <>
      <Command.Item onSelect={run(review('duplicate'))}>
        <IconCopyCheck />
        {t('mark-duplicate', 'Mark as duplicate')}
      </Command.Item>
      <SnoozeItems task={task} run={run} />
    </>
  );
};
