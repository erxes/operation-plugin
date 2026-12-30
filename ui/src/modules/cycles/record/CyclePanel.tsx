import { IconLink, IconPlayerPlay, IconPlayerStop, IconTrash } from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  Command,
  Skeleton,
  TextField,
  toast,
  type TRecordSlotProps,
  useConfirm,
  useRecordPanel,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { RecordMenu } from '~/components/RecordMenu.tsx';
import { linkTo, useClipboard } from '~/lib/clipboard.ts';
import { useMe } from '~/lib/me.ts';
import { useMutationHandlers } from '~/lib/mutations.ts';
import type { Cycle } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { CycleState, CycleTiming } from '@/cycles/CycleState.tsx';
import { cyclePath, useCycle, useCycleName, useCycleSave } from './cycleRecord.ts';

/** The cycle's name, renamed in place while the cycle is open. */
export const CycleTitle = ({ contentId }: TRecordSlotProps) => {
  const me = useMe();
  const { data: cycle } = useCycle(contentId);
  const nameOf = useCycleName();
  const { save } = useCycleSave(contentId);

  if (!cycle) return <Skeleton className="h-5 w-40" />;

  if (cycle.isCompleted || !me.can('cycle.manage')) return nameOf(cycle);

  return (
    <TextField
      scope={`operation-cycle.${cycle.id}.name`}
      value={cycle.name ?? ''}
      placeholder={nameOf({ name: null, number: cycle.number })}
      variant="title"
      onSave={(next) => {
        // A blank name goes back to the cycle's number.
        const name = next.trim() || null;

        if (name !== cycle.name) save({ name });
      }}
    />
  );
};

/** Under the name: whether the cycle runs, and how long it has left. */
export const CycleSubtitle = ({ contentId }: TRecordSlotProps) => {
  const { data: cycle } = useCycle(contentId);

  if (!cycle) return null;

  return (
    <>
      <CycleState cycle={cycle} />
      <span className="text-muted-foreground">
        <CycleTiming cycle={cycle} />
      </span>
    </>
  );
};

/** Start or delete an upcoming cycle, end the active one; a deleted one leaves the panel. */
const useCycleActions = (cycle: Cycle) => {
  const { t } = useTranslation('operation');
  const panel = useRecordPanel();
  const { confirm } = useConfirm();
  const name = useCycleName()(cycle);
  const keys = [orpc.cycles.key(), orpc.tasks.key()];
  const start = useMutation(orpc.cycles.start.mutationOptions(useMutationHandlers(keys)));
  const end = useMutation(orpc.cycles.end.mutationOptions(useMutationHandlers(keys)));

  const remove = useMutation(
    orpc.cycles.remove.mutationOptions(
      useMutationHandlers(keys, () => {
        toast({ title: t('cycle-deleted', 'Cycle deleted') });
        panel?.dismiss();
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

  // A team runs one cycle at a time: another active one has to end first.
  const openCycles = useQuery({
    ...orpc.cycles.open.queryOptions({ input: { teamId: cycle.teamId } }),
    enabled: upcoming,
  });

  const otherActive = openCycles.data?.some((other) => other.isActive && other.id !== cycle.id);

  return (
    <>
      <Command.Item onSelect={run(() => void clipboard(linkTo(cyclePath(cycle.id))))}>
        <IconLink />
        {t('copy-link', 'Copy link')}
      </Command.Item>
      {upcoming && me.can('cycle.manage') && (
        <Command.Item
          disabled={actions.pending || !openCycles.data || otherActive}
          onSelect={run(actions.start)}
        >
          <IconPlayerPlay />
          {otherActive
            ? t('start-cycle-blocked', 'Start now: end the active cycle first')
            : t('start-cycle', 'Start now')}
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
