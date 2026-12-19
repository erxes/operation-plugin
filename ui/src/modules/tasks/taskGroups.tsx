import { IconBox, IconRefresh } from '@tabler/icons-react';
import { useQueries, useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { PriorityIcon, StatusIcon } from '~/components/icons.tsx';
import { MemberAvatar } from '~/components/MemberAvatar.tsx';
import { memberName, useMembers } from '~/lib/members.ts';
import {
  PRIORITIES,
  type Status,
  STATUS_TYPE_COLORS,
  STATUS_TYPE_LABELS,
  STATUS_TYPE_ORDER,
} from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { useCycleName } from '@/cycles/record/cycleRecord.ts';
import {
  countIn,
  type GroupBy,
  type GroupFilter,
  type TaskCounts,
  useTeamStatuses,
} from './useTasks.ts';

/** One value of what the tasks group by, as a header or column shows it. */
type GroupOption = {
  value: string | null;
  name: string;
  icon: ReactNode;
  /** A status's or status type's colour, for a board column's mark. */
  color?: string;
  /** A status group's status: its "+" starts a task in it. */
  status?: Status;
};

/** A board column or list group: a value, its tasks' filter and how many match in all. */
export type TaskGroup = GroupOption & { key: string; filter: GroupFilter; total: number };

/** Urgent first, no priority last, as the list orders them. */
const PRIORITY_ORDER = [1, 2, 3, 4, 0];

/** The values, none last. */
const noneLast = (values: (string | null)[]) => [
  ...new Set([...values.filter((value) => value !== null), ...values.filter((v) => v === null)]),
];

const useStatusGroups = (teamId: string | undefined): GroupOption[] => {
  const statuses = useTeamStatuses(teamId ? [teamId] : []);

  return (statuses.get(teamId ?? '') ?? []).map((status) => ({
    value: status.id,
    name: status.name,
    icon: <StatusIcon type={status.type} color={status.color} />,
    color: status.color,
    status,
  }));
};

const useFixedGroups = (): Record<'statusType' | 'priority', GroupOption[]> => {
  const { t } = useTranslation('operation');

  return {
    statusType: STATUS_TYPE_ORDER.map((type) => {
      const [key, english] = STATUS_TYPE_LABELS[type] ?? ['', ''];

      return {
        value: String(type),
        name: t(key, english),
        icon: <StatusIcon type={type} color={STATUS_TYPE_COLORS[type]} />,
        color: STATUS_TYPE_COLORS[type],
      };
    }),
    priority: PRIORITY_ORDER.flatMap((priority) => {
      const [, key, english] = PRIORITIES.find(([value]) => value === priority) ?? [];

      return key && english
        ? [
            {
              value: String(priority),
              name: t(key, english),
              icon: <PriorityIcon priority={priority} />,
            },
          ]
        : [];
    }),
  };
};

/** Assignees, projects or cycles that have tasks here, by name, with none last. */
const useRecordGroups = (by: GroupBy, values: (string | null)[]): GroupOption[] => {
  const { t } = useTranslation('operation');
  const ids = values.filter((value) => value !== null);
  const cycleName = useCycleName();
  const members = useMembers(by === 'assignee' ? ids : []);

  const projects = useQuery({
    ...orpc.projects.list.queryOptions({ input: { ids, limit: 100 } }),
    enabled: by === 'project' && ids.length > 0,
  });

  const cycles = useQueries({
    queries: (by === 'cycle' ? ids : []).map((id) =>
      orpc.cycles.get.queryOptions({ input: { id } }),
    ),
  });

  const nameOf = (id: string) => {
    if (by === 'assignee') return memberName(members.get(id));

    if (by === 'project') return projects.data?.items.find((project) => project.id === id)?.name;

    const cycle = cycles.find((read) => read.data?.id === id)?.data;

    return cycle && cycleName(cycle);
  };

  const none = {
    assignee: t('no-assignee', 'No assignee'),
    project: t('no-project', 'No project'),
    cycle: t('no-cycle', 'No cycle'),
  }[by === 'assignee' || by === 'project' ? by : 'cycle'];

  const iconOf = (id: string | null) => {
    if (by === 'assignee') return <MemberAvatar member={id ? members.get(id) : undefined} />;

    return by === 'project' ? (
      <IconBox className="size-4" aria-hidden />
    ) : (
      <IconRefresh className="size-4" aria-hidden />
    );
  };

  const named = ids
    .map((id) => ({ value: id, name: nameOf(id) || '…', icon: iconOf(id) }))
    .toSorted((a, b) => a.name.localeCompare(b.name));

  return values.includes(null)
    ? [...named, { value: null, name: none, icon: iconOf(null) }]
    : named;
};

/** Every value a grouping can take here: a fixed set, or the ones the counts found. */
const useGroupOptions = (
  by: GroupBy,
  teamId: string | undefined,
  values: (string | null)[],
): GroupOption[] => {
  const statuses = useStatusGroups(by === 'status' ? teamId : undefined);
  const fixed = useFixedGroups();
  const records = useRecordGroups(by, noneLast(values));

  if (by === 'status') return statuses;

  if (by === 'statusType' || by === 'priority') return fixed[by];

  return records;
};

/**
 * The groups a list or board shows: each of the team's statuses, status types across teams, each
 * priority, or each assignee, project or cycle the tasks have. `all` keeps the empty ones
 * (board columns) where the set is fixed.
 */
export const useTaskGroups = (
  by: GroupBy,
  counts: TaskCounts,
  { teamId, all }: { teamId: string | undefined; all: boolean },
): TaskGroup[] => {
  const values = (counts?.groupCounts ?? []).map((row) => row.value);

  return useGroupOptions(by, teamId, values)
    .map((option) => ({
      ...option,
      key: `${by}:${option.value ?? 'none'}`,
      filter: { groupBy: by, groupValue: option.value },
      total: countIn(counts, { groupValue: option.value }),
    }))
    .filter((group) => all || group.total > 0);
};

/** A group's sub-groups that have tasks, in the same order as groups of their kind. */
export const useSubGroups = (
  by: GroupBy,
  counts: TaskCounts,
  { teamId, parent }: { teamId: string | undefined; parent: TaskGroup },
): TaskGroup[] => {
  const values = (counts?.groupCounts ?? [])
    .filter((row) => row.value === parent.filter.groupValue)
    .map((row) => row.subValue);

  return useGroupOptions(by, teamId, values)
    .map((option) => ({
      ...option,
      key: `${parent.key}/${by}:${option.value ?? 'none'}`,
      filter: { ...parent.filter, subGroupBy: by, subGroupValue: option.value },
      total: countIn(counts, { groupValue: parent.filter.groupValue, subGroupValue: option.value }),
    }))
    .filter((group) => group.total > 0);
};

/** What a task created from a group's "+" starts with: the group's (and sub-group's) values. */
export type GroupDefaults = {
  statusId?: string;
  assigneeId?: string | null;
  priority?: number;
  projectId?: string;
  cycleId?: string;
};

const defaultOf = (by: GroupBy, value: string | null): GroupDefaults => {
  if (by === 'status' && value) return { statusId: value };

  if (by === 'assignee') return { assigneeId: value };

  if (by === 'priority') return { priority: Number(value) };

  if (by === 'project' && value) return { projectId: value };

  return by === 'cycle' && value ? { cycleId: value } : {};
};

/** The group's values for a new task; none when a status type can't name the status. */
export const defaultsOf = (filter: GroupFilter): GroupDefaults | undefined =>
  filter.groupBy === 'statusType' || filter.subGroupBy === 'statusType'
    ? undefined
    : {
        ...defaultOf(filter.groupBy, filter.groupValue),
        ...(filter.subGroupBy && defaultOf(filter.subGroupBy, filter.subGroupValue ?? null)),
      };
