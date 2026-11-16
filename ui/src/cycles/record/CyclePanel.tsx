import { IconLink, IconPlayerPlay, IconPlayerStop, IconTrash } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import {
  Command,
  Skeleton,
  TextField,
  toast,
  type TRecordSlotProps,
  useConfirm,
  usePanelExpanded,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { RecordMenu } from '../../components/RecordMenu.tsx';
import { paths } from '../../layout/paths.ts';
import { linkTo, useClipboard } from '../../lib/clipboard.ts';
import { useMe } from '../../lib/me.ts';
import { useMutationHandlers } from '../../lib/mutations.ts';
import type { Cycle } from '../../lib/types.ts';
import { orpc } from '../../orpc.ts';
import { cyclePath, useCycle, useCycleName, useCycleSave } from './cycleRecord.ts';

/** The panel header's title: the cycle's name, renamed in place while the cycle is open. */
export const CycleTitle = ({ contentId }: TRecordSlotProps) => {
  const me = useMe();
  const { data: cycle } = useCycle(contentId);
  const nameOf = useCycleName();
  const { save } = useCycleSave(contentId);

  if (!cycle) return <Skeleton className="h-4 w-32" />;

  if (cycle.isCompleted || !me.can('cycle.manage')) {
    return <span className="truncate">{nameOf(cycle)}</span>;
  }

  return (
    <TextField
      scope={`operation-cycle.${cycle.id}.name`}
      value={cycle.name}
      placeholder={nameOf({ name: '', number: cycle.number })}
      variant="title"
      onSave={(next) => {
        // A blank name goes back to the one the API gives a new cycle.
        const name = next.trim() || `Cycle ${cycle.number}`;

        if (name !== cycle.name) save({ name });
      }}
    />
  );
};

/** Start or delete an upcoming cycle, end the active one; a deleted one's page goes to the list. */
const useCycleActions = (cycle: Cycle) => {
  const { t } = useTranslation('operation');
  const navigate = useNavigate();
  const expanded = usePanelExpanded();
  const { confirm } = useConfirm();
  const name = useCycleName()(cycle);
  const keys = [orpc.cycles.key(), orpc.tasks.key()];
  const start = useMutation(orpc.cycles.start.mutationOptions(useMutationHandlers(keys)));
  const end = useMutation(orpc.cycles.end.mutationOptions(useMutationHandlers(keys)));

  const remove = useMutation(
    orpc.cycles.remove.mutationOptions(
      useMutationHandlers(keys, () => {
        toast({ title: t('cycle-deleted', 'Cycle deleted') });

        if (expanded) void navigate(paths.teamCycles(cycle.teamId));
      }),
    ),
  );

  const ask = (message: string, action: () => void) =>
    void confirm({ message }).then(action, () => undefined);

  return {
    start: () => start.mutate({ id: cycle.id }),
    end: () =>
      ask(
        t(
          'end-cycle-confirm',
          'End {{name}}? Its report is frozen and open tasks move to the next cycle.',
          { name },
        ),
        () => end.mutate({ id: cycle.id }),
      ),
    remove: () =>
      ask(
        t('delete-cycle-confirm', 'Delete {{name}}? Its tasks stay, without a cycle.', { name }),
        () => remove.mutate({ id: cycle.id }),
      ),
    pending: start.isPending || end.isPending || remove.isPending,
  };
};

const CycleMenuItems = ({
  cycle,
  run,
}: {
  cycle: Cycle;
  run: (action: () => void) => () => void;
}) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const clipboard = useClipboard();
  const actions = useCycleActions(cycle);
  const upcoming = !cycle.isActive && !cycle.isCompleted;

  return (
    <>
      <Command.Item onSelect={run(() => void clipboard(linkTo(cyclePath(cycle.id))))}>
        <IconLink />
        {t('copy-link', 'Copy link')}
      </Command.Item>
      {upcoming && me.can('cycle.manage') && (
        <Command.Item disabled={actions.pending} onSelect={run(actions.start)}>
          <IconPlayerPlay />
          {t('start-cycle', 'Start now')}
        </Command.Item>
      )}
      {cycle.isActive && me.can('cycle.end') && (
        <Command.Item disabled={actions.pending} onSelect={run(actions.end)}>
          <IconPlayerStop />
          {t('end-cycle', 'End cycle')}
        </Command.Item>
      )}
      {upcoming && me.can('cycle.manage') && (
        <Command.Item
          variant="destructive"
          disabled={actions.pending}
          onSelect={run(actions.remove)}
        >
          <IconTrash />
          {t('delete-cycle', 'Delete cycle')}
        </Command.Item>
      )}
    </>
  );
};

/** The header's menu: copy the link, start, end or delete the cycle. */
export const CycleActions = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('operation');
  const { data: cycle } = useCycle(contentId);

  if (!cycle) return null;

  return (
    <RecordMenu label={t('cycle-actions', 'Cycle actions')}>
      {(run) => <CycleMenuItems cycle={cycle} run={run} />}
    </RecordMenu>
  );
};
