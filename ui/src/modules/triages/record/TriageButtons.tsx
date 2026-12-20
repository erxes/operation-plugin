import {
  IconAlarmSnooze,
  IconChevronDown,
  IconCircleCheck,
  IconCopyCheck,
  IconMessage,
  IconX,
} from '@tabler/icons-react';
import { Button, Command, DropdownMenu, IconTip, useRecordPanel } from 'erxes-ui';
import { useSetAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import { StatusIcon } from '~/components/icons.tsx';
import { useMe } from '~/lib/me.ts';
import type { Task } from '~/lib/types.ts';
import { SnoozeItems, SnoozeMenuItems } from './TriageSnooze.tsx';
import { type ReviewMode, reviewAtom } from './triageRecord.ts';
import { useTriageDecisions } from './useTriageDecisions.ts';

// A task waiting in triage: its card's buttons (`TriageCard.tsx`) and the header menu's items.
// Accept takes one click; Decline, Mark as duplicate and Accept with a note open their form in
// the card.

/** Starts `mode`'s form in the card, on the Detail tab. */
const useStartReview = (task: Task) => {
  const setReview = useSetAtom(reviewAtom);
  const panel = useRecordPanel();

  return (mode: ReviewMode) => () => {
    setReview({ id: task.id, mode });
    panel?.setTab('detail');
  };
};

/** Accept into backlog at once; the arrow picks another status, or a note to go with it. */
const AcceptButton = ({ task }: { task: Task }) => {
  const { t } = useTranslation('operation');
  const review = useStartReview(task);
  const { accept, statuses, startStatusId } = useTriageDecisions(task);
  const start = statuses.find((status) => status.id === startStatusId);

  return (
    <div className="flex gap-px">
      <Button
        size="sm"
        disabled={accept.isPending}
        title={
          start ? t('accept-into', 'Accept into {{status}}', { status: start.name }) : undefined
        }
        onClick={() => accept.mutate({ id: task.id })}
      >
        <IconCircleCheck />
        {t('accept', 'Accept')}
      </Button>
      <DropdownMenu>
        <DropdownMenu.Trigger
          render={
            <Button
              size="sm"
              disabled={accept.isPending}
              aria-label={t('accept-options', 'Accept into another status')}
            />
          }
        >
          <IconChevronDown />
        </DropdownMenu.Trigger>
        <DropdownMenu.Content align="start" className="min-w-56">
          <DropdownMenu.Label>{t('accept-into-label', 'Accept into')}</DropdownMenu.Label>
          {statuses.map((status) => (
            <DropdownMenu.Item
              key={status.id}
              onClick={() => accept.mutate({ id: task.id, statusId: status.id })}
            >
              <StatusIcon type={status.type} color={status.color} />
              {status.name}
            </DropdownMenu.Item>
          ))}
          <DropdownMenu.Separator />
          <DropdownMenu.Item onClick={review('accept')}>
            <IconMessage />
            {t('accept-with-note', 'Accept with a note…')}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu>
    </div>
  );
};

/** The card's buttons, as the member may use them. */
export const TriageActions = ({ task }: { task: Task }) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const review = useStartReview(task);

  return (
    <div className="flex items-center gap-1.5">
      {me.can('triage.convert') && <AcceptButton task={task} />}
      {me.can('triage.update') && (
        <>
          <Button size="sm" variant="outline" onClick={review('decline')}>
            <IconX />
            {t('decline', 'Decline')}
          </Button>
          <span className="flex-1" />
          <IconTip label={t('mark-duplicate', 'Mark as duplicate')}>
            <Button
              size="icon"
              variant="ghost"
              tone="muted"
              aria-label={t('mark-duplicate', 'Mark as duplicate')}
              onClick={review('duplicate')}
            >
              <IconCopyCheck />
            </Button>
          </IconTip>
          <DropdownMenu>
            <IconTip label={t('snooze', 'Snooze')}>
              <DropdownMenu.Trigger
                render={
                  <Button
                    size="icon"
                    variant="ghost"
                    tone="muted"
                    aria-label={t('snooze', 'Snooze')}
                  />
                }
              >
                <IconAlarmSnooze />
              </DropdownMenu.Trigger>
            </IconTip>
            <DropdownMenu.Content align="end">
              <SnoozeMenuItems task={task} />
            </DropdownMenu.Content>
          </DropdownMenu>
        </>
      )}
    </div>
  );
};

/** The header menu's items for a request: every decision the card offers. */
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

  return (
    <>
      {me.can('triage.convert') && (
        <Command.Item onSelect={run(review('accept'))}>
          <IconMessage />
          {t('accept-with-note', 'Accept with a note…')}
        </Command.Item>
      )}
      {me.can('triage.update') && (
        <>
          <Command.Item onSelect={run(review('decline'))}>
            <IconX />
            {t('decline-request', 'Decline request')}
          </Command.Item>
          <Command.Item onSelect={run(review('duplicate'))}>
            <IconCopyCheck />
            {t('mark-duplicate', 'Mark as duplicate')}
          </Command.Item>
          <SnoozeItems task={task} run={run} />
        </>
      )}
    </>
  );
};
