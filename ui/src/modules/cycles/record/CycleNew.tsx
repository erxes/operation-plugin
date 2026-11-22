import { IconCalendar, IconCalendarDue, IconLetterCase, IconUsersGroup } from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  DateField,
  Input,
  PanelFormLayout,
  PanelFormRow,
  Spinner,
  type TRecordDraftProps,
} from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { Picker } from '~/components/Picker.tsx';
import { ErrorState } from '~/components/States.tsx';
import { fromIsoDay, isoDayOf } from '~/lib/format.ts';
import { useMutationHandlers } from '~/lib/mutations.ts';
import { orpc } from '~/orpc.ts';
import { addDays, type CycleDays, useCycleDays, useDateProblem } from '@/cycles/cycleDates.ts';

/** What an opener may start a cycle with: the team whose cycles page it was added on. */
const Defaults = z.object({ teamId: z.string() }).partial();

const picker = { variant: 'outline' as const, className: 'w-full' };

/** The teams that plan in cycles: where a new one may go. */
const useCycleTeams = () => {
  const teams = useQuery(orpc.teams.list.queryOptions({ input: {} }));

  return {
    teams: (teams.data ?? []).filter((team) => team.cycleEnabled),
    pending: teams.isPending,
  };
};

/** The team: fixed when the cycles page of one opened the draft, else the first that plans in cycles. */
const useDraftTeam = (fixed: string | undefined) => {
  const { t } = useTranslation('operation');
  const { teams, pending } = useCycleTeams();
  const [picked, setPicked] = useState(fixed ?? null);
  const teamId = picked ?? teams[0]?.id ?? null;

  const row = (
    <PanelFormRow
      label={t('team', 'Team')}
      icon={IconUsersGroup}
      required
      error={
        !pending && !teamId
          ? t('cycles-team-needed', 'Turn cycles on for a team in its settings first.')
          : undefined
      }
    >
      <Picker
        {...picker}
        disabled={Boolean(fixed)}
        loading={pending}
        label={t('team', 'Team')}
        placeholder={t('team', 'Team')}
        options={teams.map((team) => ({ value: team.id, label: team.name }))}
        value={teamId}
        onChange={(id) => id && setPicked(id)}
      />
    </PanelFormRow>
  );

  return { teamId, row };
};

/** The start and end rows; `error` is what is wrong with the dates, shown under the start. */
const DateRows = ({
  dates,
  error,
  onStart,
  onEnd,
}: {
  dates: { startDate: Date | null; endDate: Date | null };
  error: string | undefined;
  onStart: (date: Date | null) => void;
  onEnd: (date: Date | null) => void;
}) => {
  const { t } = useTranslation('operation');

  return (
    <>
      <PanelFormRow label={t('starts', 'Starts')} icon={IconCalendar} required error={error}>
        <DateField
          aria-label={t('start-date', 'Start date')}
          value={isoDayOf(dates.startDate)}
          onSave={(day) => onStart(fromIsoDay(day))}
          placeholder={t('start-date', 'Start date')}
        />
      </PanelFormRow>
      <PanelFormRow label={t('ends', 'Ends')} icon={IconCalendarDue} required>
        <DateField
          aria-label={t('end-date', 'End date')}
          value={isoDayOf(dates.endDate)}
          onSave={(day) => onEnd(fromIsoDay(day))}
          placeholder={t('end-date', 'End date')}
        />
      </PanelFormRow>
    </>
  );
};

/** The form, once the organisation's today is known: two weeks from it unless changed. */
const CycleForm = ({
  days,
  defaults,
  onCreated,
  onCancel,
}: TRecordDraftProps & { days: CycleDays }) => {
  const { t } = useTranslation('operation');
  const start = Defaults.safeParse(defaults).data ?? {};
  const { teamId, row: teamRow } = useDraftTeam(start.teamId);
  const [name, setName] = useState('');
  const [startDate, setStartDate] = useState<Date | null>(days.today);
  const [endDate, setEndDate] = useState<Date | null>(() => addDays(days.today, 13));
  const [submitted, setSubmitted] = useState(false);
  const problem = useDateProblem(days)({ startDate, endDate }, false, null);

  const create = useMutation(
    orpc.cycles.create.mutationOptions(useMutationHandlers([orpc.cycles.key()])),
  );

  return (
    <form
      noValidate
      className="mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        setSubmitted(true);

        if (!teamId || !startDate || !endDate || problem) return;

        create.mutate(
          {
            teamId,
            name: name.trim() || undefined,
            startDate: days.toInstant(startDate),
            endDate: days.toInstant(endDate),
          },
          { onSuccess: (cycle) => onCreated(cycle.id) },
        );
      }}
    >
      <PanelFormLayout
        onCancel={onCancel}
        saving={create.isPending}
        saveLabel={t('create-cycle', 'Create cycle')}
      >
        <PanelFormRow
          label={t('name', 'Name')}
          icon={IconLetterCase}
          htmlFor="operation-cycle-name"
          hint={t('cycle-name-hint', 'Numbered when left blank')}
        >
          <Input
            id="operation-cycle-name"
            maxLength={200}
            value={name}
            variant="bordered"
            text="sm"
            placeholder={t('cycle-name', 'Cycle name')}
            onChange={(event) => setName(event.target.value)}
          />
        </PanelFormRow>
        {teamRow}
        <DateRows
          dates={{ startDate, endDate }}
          error={submitted && problem ? problem : undefined}
          onStart={setStartDate}
          onEnd={setEndDate}
        />
      </PanelFormLayout>
    </form>
  );
};

/**
 * A new cycle in core's side panel, under its "New cycle" header. Its days are the
 * organisation's, so the form waits for its time zone. Open tasks move to the next cycle when
 * one ends.
 */
export const CycleNew = (props: TRecordDraftProps) => {
  const settings = useCycleDays();

  if (settings.error) {
    return <ErrorState error={settings.error} retry={() => void settings.refetch()} />;
  }

  if (!settings.days) return <Spinner />;

  return <CycleForm {...props} days={settings.days} />;
};
