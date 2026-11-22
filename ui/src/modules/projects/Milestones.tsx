import { IconCalendar, IconFlag, IconPencil, IconPlus, IconTrash } from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Button, DateField, Input, Skeleton, toast, useConfirm, useFormat } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ProgressBar } from '~/components/Progress.tsx';
import { ErrorState } from '~/components/States.tsx';
import { fromIsoDay, isoDayOf, percent } from '~/lib/format.ts';
import { useLive } from '~/lib/live.ts';
import { useMe } from '~/lib/me.ts';
import { useMutationHandlers } from '~/lib/mutations.ts';
import type { MilestoneProgress } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';

const keys = () => [orpc.milestones.key()];

/** Name and target date: a new milestone's, or `milestone`'s when editing it. */
const MilestoneForm = ({
  projectId,
  milestone,
  onClose,
}: {
  projectId: string;
  milestone?: Pick<MilestoneProgress, 'id' | 'name' | 'targetDate'>;
  onClose: () => void;
}) => {
  const { t } = useTranslation('operation');
  const [name, setName] = useState(milestone?.name ?? '');

  const [targetDate, setTargetDate] = useState<Date | null>(() =>
    milestone?.targetDate ? new Date(milestone.targetDate) : null,
  );

  const done = () => {
    toast({
      title: milestone
        ? t('milestone-saved', 'Milestone saved')
        : t('milestone-added', 'Milestone added'),
    });
    onClose();
  };

  const create = useMutation(
    orpc.milestones.create.mutationOptions(useMutationHandlers(keys(), done)),
  );

  const update = useMutation(
    orpc.milestones.update.mutationOptions(useMutationHandlers(keys(), done)),
  );

  return (
    <form
      aria-label={
        milestone ? t('edit-milestone', 'Edit milestone') : t('add-milestone', 'Add milestone')
      }
      className="flex flex-wrap items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();

        if (!name.trim()) return;

        if (milestone) update.mutate({ id: milestone.id, name: name.trim(), targetDate });
        else create.mutate({ projectId, name: name.trim(), targetDate });
      }}
    >
      <Input
        aria-label={t('milestone-name', 'Milestone name')}
        placeholder={t('milestone-name', 'Milestone name')}
        className="h-8 min-w-0 flex-1"
        maxLength={500}
        value={name}
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => event.key === 'Escape' && onClose()}
      />
      <DateField
        aria-label={t('target-date', 'Target date')}
        value={isoDayOf(targetDate)}
        onSave={(day) => setTargetDate(fromIsoDay(day))}
        placeholder={t('target-date', 'Target date')}
      >
        <IconCalendar aria-hidden />
      </DateField>
      <Button
        type="submit"
        size="sm"
        disabled={!name.trim() || create.isPending || update.isPending}
      >
        {milestone ? t('save', 'Save') : t('add', 'Add')}
      </Button>
      <Button type="button" variant="ghost" size="sm" onClick={onClose}>
        {t('cancel', 'Cancel')}
      </Button>
    </form>
  );
};

const MilestoneRow = ({
  projectId,
  milestone,
  canManage,
}: {
  projectId: string;
  milestone: MilestoneProgress;
  canManage: boolean;
}) => {
  const { t } = useTranslation('operation');
  const format = useFormat();
  const { confirm } = useConfirm();
  const [editing, setEditing] = useState(false);
  const remove = useMutation(orpc.milestones.remove.mutationOptions(useMutationHandlers(keys())));

  if (editing) {
    return (
      <li className="px-3 py-2">
        <MilestoneForm
          projectId={projectId}
          milestone={milestone}
          onClose={() => setEditing(false)}
        />
      </li>
    );
  }

  return (
    <li className="flex items-center gap-3 px-3 py-2 text-sm">
      <IconFlag className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <span className="min-w-0 flex-1 truncate">{milestone.name}</span>
      {milestone.targetDate && (
        <span className="hidden text-xs text-muted-foreground sm:inline">
          {format.date(milestone.targetDate)}
        </span>
      )}
      <span className="w-20">
        <ProgressBar progress={milestone} />
      </span>
      <span className="w-10 text-right text-xs text-muted-foreground tabular-nums">
        {percent(milestone.totalCompletedScope, milestone.totalScope)}%
      </span>
      {canManage && (
        <Button
          variant="ghost"
          size="icon"
          className="size-7"
          aria-label={t('edit-milestone-named', 'Edit milestone {{name}}', {
            name: milestone.name,
          })}
          onClick={() => setEditing(true)}
        >
          <IconPencil className="size-4" />
        </Button>
      )}
      {canManage && (
        <Button
          variant="ghost"
          size="icon"
          className="size-7"
          aria-label={t('remove-milestone', 'Remove milestone {{name}}', {
            name: milestone.name,
          })}
          onClick={() =>
            void confirm({
              message: t(
                'remove-milestone-confirm',
                'Remove {{name}}? Its tasks stay in the project.',
                { name: milestone.name },
              ),
            }).then(() => remove.mutate({ id: milestone.id }))
          }
        >
          <IconTrash className="size-4" />
        </Button>
      )}
    </li>
  );
};

/** A project's milestones with their progress; tasks join one from the task's panel. */
export const Milestones = ({ projectId }: { projectId: string }) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const milestones = useQuery(orpc.milestones.progress.queryOptions({ input: { projectId } }));
  const [adding, setAdding] = useState(false);
  const canManage = me.can('milestone.manage');

  useLive([`milestones.${projectId}`, 'tasks'], [orpc.milestones.key()]);

  return (
    <section aria-labelledby="operation-milestones" className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h2 id="operation-milestones" className="text-sm font-semibold">
          {t('milestones', 'Milestones')}
        </h2>
        {canManage && !adding && (
          <Button variant="ghost" size="sm" onClick={() => setAdding(true)}>
            <IconPlus />
            {t('add-milestone', 'Add milestone')}
          </Button>
        )}
      </div>
      {adding && <MilestoneForm projectId={projectId} onClose={() => setAdding(false)} />}
      {milestones.error && (
        <ErrorState error={milestones.error} retry={() => void milestones.refetch()} />
      )}
      {milestones.isPending && <Skeleton className="h-16 w-full" />}
      {milestones.data?.length === 0 && !adding && (
        <p className="text-sm text-muted-foreground">
          {t('no-milestones', 'No milestones. Add one to split the project into stages.')}
        </p>
      )}
      {Boolean(milestones.data?.length) && (
        <ul className="flex flex-col divide-y rounded-lg border">
          {/* By target date, the next one first; undated milestones last. */}
          {milestones.data
            ?.toSorted(
              (a, b) =>
                (a.targetDate ? new Date(a.targetDate).getTime() : Infinity) -
                (b.targetDate ? new Date(b.targetDate).getTime() : Infinity),
            )
            .map((milestone) => (
              <MilestoneRow
                key={milestone.id}
                projectId={projectId}
                milestone={milestone}
                canManage={canManage}
              />
            ))}
        </ul>
      )}
    </section>
  );
};
