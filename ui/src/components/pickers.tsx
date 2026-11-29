import { ColorMark } from './ColorMark.tsx';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ESTIMATE_POINTS,
  PRIORITIES,
  STATUS_TYPE_COLORS,
  STATUS_TYPE_LABELS,
  STATUS_TYPE_ORDER,
  type Team,
} from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { useCycleName } from '@/cycles/record/cycleRecord.ts';
import { PriorityIcon, StatusIcon } from './icons.tsx';
import { MultiPicker, Picker } from './Picker.tsx';

export type Variant = {
  variant?: 'ghost' | 'outline' | 'cell';
  disabled?: boolean;
  className?: string;
  placeholder?: string;
  iconOnly?: boolean;
  /** What the closed control shows instead of the value, as in a bulk action bar. */
  display?: ReactNode;
};

/** A team's statuses in board order: type (backlog first), then the team's order. */
export const useStatusOptions = (teamId: string | undefined) => {
  const { data = [] } = useQuery({
    ...orpc.statuses.list.queryOptions({ input: { teamId: teamId ?? '' } }),
    enabled: Boolean(teamId),
  });

  return data
    .toSorted(
      (a, b) =>
        STATUS_TYPE_ORDER.indexOf(a.type) - STATUS_TYPE_ORDER.indexOf(b.type) || a.order - b.order,
    )
    .map((status) => ({
      value: status.id,
      label: status.name,
      icon: <StatusIcon type={status.type} color={status.color} />,
    }));
};

/** The five status types, which every team's statuses belong to. */
export const useStatusTypeOptions = () => {
  const { t } = useTranslation('operation');

  return STATUS_TYPE_ORDER.map((type) => {
    const [key, english] = STATUS_TYPE_LABELS[type] ?? ['', ''];

    return {
      value: String(type),
      label: t(key, english),
      icon: <StatusIcon type={type} color={STATUS_TYPE_COLORS[type]} />,
    };
  });
};

export const usePriorityOptions = () => {
  const { t } = useTranslation('operation');

  return PRIORITIES.map(([priority, key, english]) => ({
    value: String(priority),
    label: t(key, english),
    icon: <PriorityIcon priority={priority} />,
  }));
};

/** A team's active projects, plus `keepId` when it has ended. */
export const useProjectOptions = (teamId: string | undefined, keepId?: string | null) => {
  const { data } = useQuery({
    ...orpc.projects.list.queryOptions({
      input: { teamIds: [teamId ?? ''], active: true, limit: 100, keepId: keepId ?? undefined },
    }),
    enabled: Boolean(teamId),
  });

  return (data?.items ?? []).map((project) => ({
    value: project.id,
    label: project.name,
    icon: <StatusIcon type={project.status} color={STATUS_TYPE_COLORS[project.status]} />,
  }));
};

export const StatusPicker = ({
  teamId,
  value,
  onChange,
  ...rest
}: Variant & { teamId: string; value: string; onChange: (id: string) => void }) => {
  const { t } = useTranslation('operation');

  return (
    <Picker
      {...rest}
      label={t('status', 'Status')}
      value={value}
      onChange={(id) => id && onChange(id)}
      options={useStatusOptions(teamId)}
    />
  );
};

/** A project's status: one of the five status types. */
export const ProjectStatusPicker = ({
  value,
  onChange,
  ...rest
}: Variant & { value: number; onChange: (type: number) => void }) => {
  const { t } = useTranslation('operation');

  return (
    <Picker
      {...rest}
      label={t('status', 'Status')}
      value={String(value)}
      onChange={(next) => next && onChange(Number(next))}
      options={useStatusTypeOptions()}
    />
  );
};

/** With `none` (filters), clearing gives null; without, a task's priority is always set. */
export const PriorityPicker = ({
  value,
  onChange,
  none,
  ...rest
}: Variant & {
  value: number | null;
  onChange: (priority: number | null) => void;
  none?: string;
}) => {
  const { t } = useTranslation('operation');

  return (
    <Picker
      {...rest}
      label={t('priority', 'Priority')}
      value={value === null ? null : String(value)}
      none={none}
      onChange={(next) => onChange(next === null ? (none ? null : 0) : Number(next))}
      options={usePriorityOptions()}
    />
  );
};

export const ProjectPicker = ({
  teamId,
  value,
  onChange,
  ...rest
}: Variant & {
  teamId: string;
  value: string | null;
  onChange: (id: string | null) => void;
}) => {
  const { t } = useTranslation('operation');

  return (
    <Picker
      {...rest}
      label={t('project', 'Project')}
      value={value}
      onChange={onChange}
      none={t('no-project', 'No project')}
      options={useProjectOptions(teamId, value)}
    />
  );
};

export const MilestonePicker = ({
  projectId,
  value,
  onChange,
  ...rest
}: Variant & {
  projectId: string;
  value: string | null;
  onChange: (id: string | null) => void;
}) => {
  const { t } = useTranslation('operation');

  const { data } = useQuery(
    orpc.milestones.list.queryOptions({ input: { projectId, limit: 100 } }),
  );

  return (
    <Picker
      {...rest}
      label={t('milestone', 'Milestone')}
      value={value}
      onChange={onChange}
      none={t('no-milestone', 'No milestone')}
      options={(data?.items ?? []).map((milestone) => ({
        value: milestone.id,
        label: milestone.name,
      }))}
    />
  );
};

/** The team's current and upcoming cycles, plus the task's own if it has ended. */
export const CyclePicker = ({
  teamId,
  value,
  onChange,
  ...rest
}: Variant & {
  teamId: string;
  value: string | null;
  onChange: (id: string | null) => void;
}) => {
  const { t } = useTranslation('operation');
  const nameOf = useCycleName();
  const open = useQuery(orpc.cycles.open.queryOptions({ input: { teamId } }));
  const ended = open.isSuccess && Boolean(value) && !open.data.some((cycle) => cycle.id === value);

  const own = useQuery({
    ...orpc.cycles.get.queryOptions({ input: { id: value ?? '' } }),
    enabled: ended,
  });

  const cycles = [...(open.data ?? []), ...(ended && own.data ? [own.data] : [])];

  return (
    <Picker
      {...rest}
      label={t('cycle', 'Cycle')}
      value={value}
      onChange={onChange}
      none={t('no-cycle', 'No cycle')}
      options={cycles.map((cycle) => ({
        value: cycle.id,
        label: nameOf(cycle),
      }))}
    />
  );
};

export const TagsPicker = ({
  values,
  onChange,
  ...rest
}: Variant & { values: string[]; onChange: (ids: string[]) => void }) => {
  const { t } = useTranslation('operation');
  const { data = [] } = useQuery(orpc.tags.list.queryOptions({ input: {} }));

  return (
    <MultiPicker
      {...rest}
      label={t('tags', 'Tags')}
      placeholder={t('add-tags', 'Add tags')}
      values={values}
      onChange={onChange}
      options={data.map((tag) => ({
        value: tag.id,
        label: tag.name,
        icon: <ColorMark className="size-2.5 shrink-0 rounded-full" color={tag.color} />,
      }))}
    />
  );
};

export const EstimatePicker = ({
  team,
  value,
  onChange,
  ...rest
}: Variant & {
  team: Pick<Team, 'estimateType'>;
  value: number | null;
  onChange: (points: number | null) => void;
}) => {
  const { t } = useTranslation('operation');

  return (
    <Picker
      {...rest}
      label={t('estimate', 'Estimate')}
      value={value === null ? null : String(value)}
      onChange={(next) => onChange(next ? Number(next) : null)}
      none={t('no-estimate', 'No estimate')}
      options={(ESTIMATE_POINTS[team.estimateType] ?? []).map((points) => ({
        value: String(points),
        label:
          points === 1 ? t('point', '1 point') : t('points', '{{count}} points', { count: points }),
      }))}
    />
  );
};
