import {
  IconAntennaBars5,
  IconBriefcase,
  IconProgress,
  IconTrash,
  IconUserCircle,
  IconX,
} from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Button, CommandBar, Separator, toast, useConfirm } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { MemberPicker } from '../components/MemberPicker.tsx';
import {
  PriorityPicker,
  ProjectPicker,
  ProjectStatusPicker,
  StatusPicker,
} from '../components/pickers.tsx';
import { useMe } from '../lib/me.ts';
import { useWide } from '../lib/useWide.ts';
import { useMutationHandlers } from '../lib/mutations.ts';
import type { Status, Task } from '../lib/types.ts';
import { orpc } from '../orpc.ts';
import { type BulkJob, chunks, useBulkUpdate } from './useTaskChanges.ts';

type Props = {
  tasks: Task[];
  statuses: Map<string, Status[]>;
  onClear: () => void;
};

/** Deletes the selection, 100 tasks a call, after the member confirms. */
const useBulkRemove = (onDone: () => void) => {
  const { t } = useTranslation('operation');
  const { confirm } = useConfirm();

  const remove = useMutation(
    orpc.tasks.removeMany.mutationOptions(useMutationHandlers([orpc.tasks.key()])),
  );

  const removeAll = async (ids: string[]) => {
    try {
      const removed = await Promise.all(
        chunks(ids, 100).map((batch) => remove.mutateAsync({ ids: batch })),
      );

      toast({
        title: t('tasks-deleted', 'Deleted {{count}} tasks', {
          count: removed.flatMap((batch) => batch.ids).length,
        }),
      });
      onDone();
    } catch {
      // useMutationHandlers showed the API's message; the selection stays for another try.
    }
  };

  return (ids: string[]) =>
    void confirm({
      message: t('delete-tasks-confirm', 'Delete {{count}} tasks?', { count: ids.length }),
      options: {
        description: t('delete-tasks-hint', 'Their notes and history go with them.'),
        okLabel: t('delete', 'Delete'),
        variants: { ok: 'destructive' },
      },
    }).then(() => removeAll(ids));
};

/** A status for the selection: one team's, or a type that each team maps to its first such status. */
const useStatusChange = (
  tasks: Task[],
  statuses: Map<string, Status[]>,
  change: (jobs: BulkJob[]) => Promise<void>,
) => {
  const ids = tasks.map((task) => task.id);
  const teamIds = [...new Set(tasks.map((task) => task.teamId))];

  const toType = (type: number) => {
    const jobs = teamIds.flatMap((teamId): BulkJob[] => {
      const status = statuses.get(teamId)?.find((each) => each.type === type);
      const ofTeam = tasks.filter((task) => task.teamId === teamId).map((task) => task.id);

      return status
        ? [{ ids: ofTeam, changes: { statusId: status.id }, shown: { statusType: type } }]
        : [];
    });

    void change(jobs);
  };

  const toStatus = (statusId: string) => {
    const status = [...statuses.values()].flat().find((each) => each.id === statusId);

    void change([{ ids, changes: { statusId }, shown: status ? { statusType: status.type } : {} }]);
  };

  return { toType, toStatus };
};

/** An action's icon, and its name: visible when wide, for screen readers on a phone. */
const Action = ({ icon, label }: { icon: ReactNode; label: string }) => {
  const wide = useWide();

  return (
    <>
      {icon}
      <span className={wide ? 'truncate' : 'sr-only'}>{label}</span>
    </>
  );
};

/** One team's statuses, or the status types across teams. */
const StatusAction = ({
  teamId,
  disabled,
  onStatus,
  onType,
}: {
  teamId: string | undefined;
  disabled: boolean;
  onStatus: (statusId: string) => void;
  onType: (type: number) => void;
}) => {
  const { t } = useTranslation('operation');

  return teamId ? (
    <StatusPicker
      teamId={teamId}
      value=""
      variant="ghost"
      disabled={disabled}
      display={<Action icon={<IconProgress />} label={t('status', 'Status')} />}
      onChange={onStatus}
    />
  ) : (
    <ProjectStatusPicker
      value={0}
      variant="ghost"
      disabled={disabled}
      display={<Action icon={<IconProgress />} label={t('status', 'Status')} />}
      onChange={onType}
    />
  );
};

/**
 * The floating bar for the selected tasks. A status or project belongs to a
 * team: across teams the status is a type, each team's first of it, and the
 * project waits for tasks of one team.
 */
export const BulkBar = ({ tasks, statuses, onClear }: Props) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const bulk = useBulkUpdate();
  const remove = useBulkRemove(onClear);
  const ids = tasks.map((task) => task.id);
  const teamIds = [...new Set(tasks.map((task) => task.teamId))];
  const [onlyTeam] = teamIds.length === 1 ? teamIds : [];
  const canUpdate = me.can('task.update');
  const all = (changes: BulkJob['changes']) => void bulk.change([{ ids, changes }]);

  const { toType, toStatus } = useStatusChange(tasks, statuses, bulk.change);

  return (
    <CommandBar open={ids.length > 0}>
      <CommandBar.Bar role="toolbar" aria-label={t('selected-tasks', 'Selected tasks')}>
        <span
          className="px-2 text-sm font-medium whitespace-nowrap tabular-nums"
          aria-live="polite"
        >
          {t('selected-count', '{{count}} selected', { count: ids.length })}
        </span>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t('clear-selection', 'Clear selection')}
          onClick={onClear}
        >
          <IconX />
        </Button>
        <Separator orientation="vertical" className="h-5" />
        <StatusAction
          teamId={onlyTeam}
          disabled={!canUpdate || bulk.pending}
          onStatus={toStatus}
          onType={toType}
        />
        <PriorityPicker
          value={null}
          variant="ghost"
          disabled={!canUpdate || bulk.pending}
          display={<Action icon={<IconAntennaBars5 />} label={t('priority', 'Priority')} />}
          onChange={(priority) => all({ priority: priority ?? 0 })}
        />
        <MemberPicker
          teamIds={teamIds}
          value={null}
          variant="ghost"
          disabled={!canUpdate || bulk.pending}
          display={<Action icon={<IconUserCircle />} label={t('assignee', 'Assignee')} />}
          onChange={(assigneeId) => all({ assigneeId })}
        />
        {onlyTeam && (
          <ProjectPicker
            teamId={onlyTeam}
            value={null}
            variant="ghost"
            disabled={!canUpdate || bulk.pending}
            display={<Action icon={<IconBriefcase />} label={t('project', 'Project')} />}
            onChange={(projectId) => all({ projectId })}
          />
        )}
        {me.can('task.remove') && (
          <Button variant="ghost" tone="destructive" onClick={() => remove(ids)}>
            <Action icon={<IconTrash />} label={t('delete', 'Delete')} />
          </Button>
        )}
      </CommandBar.Bar>
    </CommandBar>
  );
};
