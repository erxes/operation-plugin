import { useQuery } from '@tanstack/react-query';
import { IconChevronLeft } from '@tabler/icons-react';
import { Button } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { ColorMark } from '~/components/ColorMark.tsx';
import { type PickerOption, PickerList } from '~/components/Picker.tsx';
import { useTeamMemberOptions } from '~/components/MemberPicker.tsx';
import {
  usePriorityOptions,
  useProjectOptions,
  useStatusOptions,
  useStatusTypeOptions,
} from '~/components/pickers.tsx';
import { useCycleName } from '@/cycles/record/cycleRecord.ts';
import { ESTIMATE_POINTS, type Task } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import type { BulkJob } from './useTaskChanges.ts';
import { useTeamStatuses } from './useTasks.ts';

/** A list of choices inside the Actions menu, with the way back. */
export const SubPage = ({
  options,
  onSelect,
  onBack,
  ...list
}: {
  options: PickerOption[];
  onSelect: (value: string) => void;
  onBack: () => void;
  onSearch?: (search: string) => void;
  loading?: boolean;
}) => {
  const { t } = useTranslation('operation');

  return (
    <>
      <Button variant="ghost" className="w-full justify-start" onClick={onBack}>
        <IconChevronLeft />
        {t('back', 'Back')}
      </Button>
      <PickerList {...list} options={options} selected={() => false} onSelect={onSelect} />
    </>
  );
};

/**
 * A status for the selection: one team's, or a type that each team maps to
 * its first status of that type.
 */
const useStatusJobs = (tasks: Task[], teamIds: string[]) => {
  const statuses = useTeamStatuses(teamIds);

  return (value: string): BulkJob[] => {
    if (teamIds.length === 1) {
      const status = statuses.get(teamIds[0] ?? '')?.find((each) => each.id === value);

      return [
        {
          ids: tasks.map((task) => task.id),
          changes: { statusId: value },
          shown: status ? { statusType: status.type } : {},
        },
      ];
    }

    return teamIds.flatMap((teamId): BulkJob[] => {
      const status = statuses.get(teamId)?.find((each) => each.type === Number(value));
      const ids = tasks.filter((task) => task.teamId === teamId).map((task) => task.id);

      return status
        ? [{ ids, changes: { statusId: status.id }, shown: { statusType: status.type } }]
        : [];
    });
  };
};

/** A "none" option's value: the change clears the field. */
const NONE = '';

const orNull = (value: string) => (value === NONE ? null : value);

/** Every tag, to add to the selection or take off it. */
const useLabelOptions = (): PickerOption[] => {
  const { data = [] } = useQuery(orpc.tags.list.queryOptions({ input: {} }));

  return data.map((tag) => ({
    value: tag.id,
    label: tag.name,
    icon: <ColorMark className="size-2.5 shrink-0 rounded-full" color={tag.color} />,
  }));
};

/** The team's estimate points, then "No estimate"; none when it doesn't estimate. */
const useEstimateOptions = (teamId: string | undefined) => {
  const { t } = useTranslation('operation');

  const team = useQuery({
    ...orpc.teams.get.queryOptions({ input: { id: teamId ?? '' } }),
    enabled: Boolean(teamId),
  });

  const points = ESTIMATE_POINTS[team.data?.estimateType ?? 0] ?? [];

  const options: PickerOption[] = points.length
    ? [
        ...points.map((each) => ({
          value: String(each),
          label: t('points', '{{count}} points', { count: each }),
        })),
        { value: NONE, label: t('no-estimate', 'No estimate') },
      ]
    : [];

  return {
    options,
    change: (value: string): BulkJob['changes'] => ({
      estimatePoint: value === NONE ? null : Number(value),
    }),
  };
};

/** The team's current and upcoming cycles, then "No cycle". */
const useCycleOptions = (teamId: string | undefined) => {
  const { t } = useTranslation('operation');
  const nameOf = useCycleName();

  const open = useQuery({
    ...orpc.cycles.open.queryOptions({ input: { teamId: teamId ?? '' } }),
    enabled: Boolean(teamId),
  });

  return {
    options: [
      ...(open.data ?? []).map((cycle) => ({ value: cycle.id, label: nameOf(cycle) })),
      { value: NONE, label: t('no-cycle', 'No cycle') },
    ],
    change: (value: string): BulkJob['changes'] => ({ cycleId: orNull(value) }),
  };
};

/** Days from today to each preset, worked out when picked. */
const DUE_DAYS = {
  today: () => 0,
  tomorrow: () => 1,
  friday: () => (5 - new Date().getDay() + 7) % 7,
  week: () => 7,
};

type Due = keyof typeof DUE_DAYS;

const isDue = (value: string): value is Due => value in DUE_DAYS;

/** A day `days` from today, at local midnight, as the date pickers save one. */
const dayFromToday = (days: number) => {
  const today = new Date();

  return new Date(today.getFullYear(), today.getMonth(), today.getDate() + days);
};

/** Due dates Linear offers for a selection: today, tomorrow, this Friday, a week out, none. */
const useDueOptions = () => {
  const { t } = useTranslation('operation');

  return {
    options: [
      { value: 'today', label: t('due-today', 'Today') },
      { value: 'tomorrow', label: t('due-tomorrow', 'Tomorrow') },
      { value: 'friday', label: t('due-friday', 'This Friday') },
      { value: 'week', label: t('due-week', 'In one week') },
      { value: NONE, label: t('no-due-date', 'No due date') },
    ],
    change: (value: string): BulkJob['changes'] => ({
      targetDate: isDue(value) ? dayFromToday(DUE_DAYS[value]()) : null,
    }),
  };
};

/** The Actions menu's pages after the first, one per property. */
export const PROPERTY_PAGES = [
  'assignee',
  'status',
  'priority',
  'project',
  'cycle',
  'addTag',
  'removeTag',
  'estimate',
  'due',
] as const;

export type PropertyPage = (typeof PROPERTY_PAGES)[number];

type PageList = {
  options: PickerOption[];
  onSelect: (value: string) => void;
  onSearch?: (search: string) => void;
  loading?: boolean;
};

/**
 * Each property page's choices and what picking one changes on the selection. A status, project,
 * cycle or estimate belongs to one team, so those pages need tasks of one team.
 */
export const usePropertyPages = (
  tasks: Task[],
  apply: (jobs: BulkJob[]) => void,
): Record<PropertyPage, PageList> & { onlyTeam: string | undefined } => {
  const ids = tasks.map((task) => task.id);
  const teamIds = [...new Set(tasks.map((task) => task.teamId))];
  const [onlyTeam] = teamIds.length === 1 ? teamIds : [];
  const statusJobs = useStatusJobs(tasks, teamIds);
  const members = useTeamMemberOptions(teamIds);
  const statuses = useStatusOptions(onlyTeam);
  const statusTypes = useStatusTypeOptions();
  const priorities = usePriorityOptions();
  const projects = useProjectOptions(onlyTeam);
  const labels = useLabelOptions();
  const estimates = useEstimateOptions(onlyTeam);
  const cycles = useCycleOptions(onlyTeam);
  const due = useDueOptions();
  const all = (changes: BulkJob['changes']) => apply([{ ids, changes }]);

  return {
    onlyTeam,
    assignee: { ...members, onSelect: (assigneeId) => all({ assigneeId }) },
    status: {
      options: onlyTeam ? statuses : statusTypes,
      onSelect: (value) => apply(statusJobs(value)),
    },
    priority: { options: priorities, onSelect: (value) => all({ priority: Number(value) }) },
    project: {
      options: projects,
      onSelect: (projectId) => all({ projectId, milestoneId: null }),
    },
    cycle: { options: cycles.options, onSelect: (value) => all(cycles.change(value)) },
    addTag: { options: labels, onSelect: (id) => all({ addTagIds: [id] }) },
    removeTag: { options: labels, onSelect: (id) => all({ removeTagIds: [id] }) },
    estimate: { options: estimates.options, onSelect: (value) => all(estimates.change(value)) },
    due: { options: due.options, onSelect: (value) => all(due.change(value)) },
  };
};
