import { useMutation } from '@tanstack/react-query';
import { Button, Dialog, Input, Label, toast } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { DateField } from '../components/DateField.tsx';
import { paths } from '../layout/paths.ts';
import { useMutationHandlers } from '../lib/mutations.ts';
import type { Cycle } from '../lib/types.ts';
import { orpc } from '../orpc.ts';

const today = () => {
  const date = new Date();

  date.setHours(0, 0, 0, 0);

  return date;
};

const addDays = (date: Date, days: number) => new Date(date.getTime() + days * 86_400_000);

type Draft = { name: string; startDate: Date | null; endDate: Date | null };

/** What is wrong with the dates, as the API would refuse them; null when they are fine. */
const useDateProblem = (draft: Draft, started: boolean, savedStart: Date | null) => {
  const { t } = useTranslation('operation');

  if (!draft.startDate || !draft.endDate) return t('cycle-dates-missing', 'Pick both dates.');

  if (draft.startDate > draft.endDate) {
    return t('cycle-dates-invalid', 'The cycle must end on or after the day it starts.');
  }

  const moved = draft.startDate.getTime() !== savedStart?.getTime();

  if (!started && moved && draft.startDate < today()) {
    return t('cycle-start-past', 'A cycle that hasn’t started can’t start in the past.');
  }

  return null;
};

/** Name and dates, shared by New cycle and Edit cycle. */
const CycleFields = ({
  draft,
  onChange,
  startLocked,
}: {
  draft: Draft;
  onChange: (changes: Partial<Draft>) => void;
  startLocked: boolean;
}) => {
  const { t } = useTranslation('operation');

  return (
    <>
      <div className="flex flex-col gap-2">
        <Label htmlFor="cycle-name">{t('name-optional', 'Name (optional)')}</Label>
        <Input
          id="cycle-name"
          maxLength={200}
          value={draft.name}
          onChange={(event) => onChange({ name: event.target.value })}
          placeholder={t('cycle-name-hint', 'Numbered when left blank')}
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="flex min-w-0 flex-col gap-2">
          <span className="text-sm font-medium">{t('starts', 'Starts')}</span>
          <DateField
            variant="outline"
            value={draft.startDate}
            onChange={(startDate) => onChange({ startDate })}
            placeholder={t('start-date', 'Start date')}
          />
          {startLocked && (
            <span className="text-xs text-muted-foreground">
              {t('cycle-started-hint', 'Started cycles may keep a past start.')}
            </span>
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <span className="text-sm font-medium">{t('ends', 'Ends')}</span>
          <DateField
            variant="outline"
            value={draft.endDate}
            onChange={(endDate) => onChange({ endDate })}
            placeholder={t('end-date', 'End date')}
          />
        </div>
      </div>
    </>
  );
};

/** The dialog frame: title, fields, the date problem and the buttons. */
const CycleDialogFrame = ({
  open,
  onOpenChange,
  title,
  description,
  submitLabel,
  pending,
  started,
  savedStart,
  initial,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  submitLabel: string;
  pending: boolean;
  started: boolean;
  /** Edit's saved start; a new cycle has none, so its start always counts as moved. */
  savedStart: Date | null;
  initial: Draft;
  onSubmit: (draft: { name: string; startDate: Date; endDate: Date }) => void;
}) => {
  const { t } = useTranslation('operation');
  const [draft, setDraft] = useState(initial);
  const problem = useDateProblem(draft, started, savedStart);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <Dialog.Content className="max-w-md">
        <Dialog.Header>
          <Dialog.Title>{title}</Dialog.Title>
          <Dialog.Description>{description}</Dialog.Description>
        </Dialog.Header>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();

            if (draft.startDate && draft.endDate && !problem) {
              onSubmit({
                name: draft.name.trim(),
                startDate: draft.startDate,
                endDate: draft.endDate,
              });
            }
          }}
        >
          <CycleFields
            draft={draft}
            startLocked={started}
            onChange={(changes) => setDraft((before) => ({ ...before, ...changes }))}
          />
          {problem && draft.startDate && draft.endDate && (
            <p className="text-sm text-destructive" role="alert">
              {problem}
            </p>
          )}
          <Dialog.Footer>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              {t('cancel', 'Cancel')}
            </Button>
            <Button type="submit" disabled={Boolean(problem) || pending}>
              {submitLabel}
            </Button>
          </Dialog.Footer>
        </form>
      </Dialog.Content>
    </Dialog>
  );
};

export const CycleCreateDialog = ({
  teamId,
  open,
  onOpenChange,
}: {
  teamId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) => {
  const { t } = useTranslation('operation');
  const navigate = useNavigate();

  const create = useMutation(
    orpc.cycles.create.mutationOptions(useMutationHandlers([orpc.cycles.key()])),
  );

  return (
    <CycleDialogFrame
      key={String(open)}
      open={open}
      onOpenChange={onOpenChange}
      title={t('new-cycle', 'New cycle')}
      description={t(
        'new-cycle-hint',
        'A cycle is a fixed stretch of work. Open tasks move to the next one when it ends.',
      )}
      submitLabel={t('create-cycle', 'Create cycle')}
      pending={create.isPending}
      started={false}
      savedStart={null}
      initial={{ name: '', startDate: today(), endDate: addDays(today(), 13) }}
      onSubmit={({ name, ...dates }) =>
        create.mutate(
          { teamId, name: name || undefined, ...dates },
          {
            onSuccess: (cycle) => {
              toast({ title: t('cycle-created', 'Cycle created') });
              onOpenChange(false);
              void navigate(paths.cycle(teamId, cycle.id));
            },
          },
        )
      }
    />
  );
};

/** Rename or move an active or upcoming cycle, checked like a new one. */
export const CycleEditDialog = ({
  cycle,
  open,
  onOpenChange,
}: {
  cycle: Cycle;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) => {
  const { t } = useTranslation('operation');

  const update = useMutation(
    orpc.cycles.update.mutationOptions(
      useMutationHandlers([orpc.cycles.key()], () => {
        toast({ title: t('cycle-saved', 'Cycle saved') });
        onOpenChange(false);
      }),
    ),
  );

  return (
    <CycleDialogFrame
      key={`${String(open)}-${cycle.updatedAt.toString()}`}
      open={open}
      onOpenChange={onOpenChange}
      title={t('edit-cycle', 'Edit cycle')}
      description={t('edit-cycle-hint', 'Dates may not overlap another cycle of the team.')}
      submitLabel={t('save', 'Save')}
      pending={update.isPending}
      started={cycle.isActive}
      savedStart={new Date(cycle.startDate)}
      initial={{
        name: cycle.name,
        startDate: new Date(cycle.startDate),
        endDate: new Date(cycle.endDate),
      }}
      onSubmit={({ name, startDate, endDate }) =>
        update.mutate({
          id: cycle.id,
          // A blank name goes back to the one the API gives a new cycle.
          name: name || `Cycle ${cycle.number}`,
          // An unchanged start is left out, so an active cycle's past start passes.
          ...(startDate.getTime() === new Date(cycle.startDate).getTime() ? {} : { startDate }),
          endDate,
        })
      }
    />
  );
};
