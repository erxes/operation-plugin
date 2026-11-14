import { useQuery } from '@tanstack/react-query';
import { DatePicker } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { memberName, useMemberSearch, useMembers } from '../lib/members.ts';
import {
  ESTIMATE_POINTS,
  PRIORITIES,
  STATUS_TYPE_COLORS,
  STATUS_TYPE_LABELS,
  STATUS_TYPE_ORDER,
  type Team,
} from '../lib/types.ts';
import { orpc } from '../orpc.ts';
import { PriorityIcon, StatusIcon } from './icons.tsx';
import { MemberAvatar } from './MemberAvatar.tsx';
import { MultiPicker, Picker } from './Picker.tsx';

type Variant = {
  variant?: 'ghost' | 'outline';
  disabled?: boolean;
  className?: string;
  placeholder?: string;
  iconOnly?: boolean;
};

export const StatusPicker = ({
  teamId,
  value,
  onChange,
  ...rest
}: Variant & { teamId: string; value: string; onChange: (id: string) => void }) => {
  const { t } = useTranslation('operation');
  const { data = [] } = useQuery(orpc.statuses.list.queryOptions({ input: { teamId } }));
  const sorted = data.toSorted(
    (a, b) =>
      STATUS_TYPE_ORDER.indexOf(a.type) - STATUS_TYPE_ORDER.indexOf(b.type) || a.order - b.order,
  );

  return (
    <Picker
      {...rest}
      label={t('status', 'Status')}
      value={value}
      onChange={(id) => id && onChange(id)}
      options={sorted.map((status) => ({
        value: status.id,
        label: status.name,
        icon: <StatusIcon type={status.type} color={status.color} />,
      }))}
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
      options={STATUS_TYPE_ORDER.map((type) => {
        const [key, english] = STATUS_TYPE_LABELS[type] ?? ['', ''];

        return {
          value: String(type),
          label: t(key, english),
          icon: <StatusIcon type={type} color={STATUS_TYPE_COLORS[type]} />,
        };
      })}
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
      options={PRIORITIES.map(([priority, key, english]) => ({
        value: String(priority),
        label: t(key, english),
        icon: <PriorityIcon priority={priority} />,
      }))}
    />
  );
};

/**
 * A team member of the given teams, or anyone in the organisation when no
 * team is given (project leads, team settings).
 */
export const MemberPicker = ({
  teamIds,
  value,
  onChange,
  label,
  none,
  ...rest
}: Variant & {
  teamIds?: string[];
  value: string | null | undefined;
  onChange: (id: string | null) => void;
  label?: string;
  none?: string;
}) => {
  const { t } = useTranslation('operation');
  const [search, setSearch] = useState('');
  const inTeams = Boolean(teamIds?.length);
  const teamMembers = useQuery({
    ...orpc.teams.members.queryOptions({ input: { teamIds: teamIds ?? [] } }),
    enabled: inTeams,
  });
  const byId = useMembers([...(teamMembers.data ?? []).map((row) => row.memberId), value]);
  const found = useMemberSearch(search);
  const members = inTeams
    ? (teamMembers.data ?? []).flatMap((row) => byId.get(row.memberId) ?? [])
    : (found.data ?? []);
  const current = value ? byId.get(value) : undefined;

  return (
    <Picker
      {...rest}
      label={label ?? t('assignee', 'Assignee')}
      value={value}
      onChange={onChange}
      none={none ?? t('unassigned', 'Unassigned')}
      onSearch={inTeams ? undefined : setSearch}
      loading={inTeams ? teamMembers.isPending : found.isFetching}
      display={
        current ? (
          <>
            <MemberAvatar member={current} size="xs" />
            <span className="truncate">{memberName(current)}</span>
          </>
        ) : undefined
      }
      options={members.map((member) => ({
        value: member.id,
        label: memberName(member),
        icon: <MemberAvatar member={member} size="xs" />,
      }))}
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
  const { data } = useQuery(
    orpc.projects.list.queryOptions({
      input: { teamIds: [teamId], active: true, limit: 100, keepId: value ?? undefined },
    }),
  );

  return (
    <Picker
      {...rest}
      label={t('project', 'Project')}
      value={value}
      onChange={onChange}
      none={t('no-project', 'No project')}
      options={(data?.items ?? []).map((project) => ({
        value: project.id,
        label: project.name,
        icon: <StatusIcon type={project.status} color={STATUS_TYPE_COLORS[project.status]} />,
      }))}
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
  taskId,
  value,
  onChange,
  ...rest
}: Variant & {
  teamId: string;
  taskId?: string;
  value: string | null;
  onChange: (id: string | null) => void;
}) => {
  const { t } = useTranslation('operation');
  const { data = [] } = useQuery(orpc.cycles.open.queryOptions({ input: { teamId, taskId } }));

  return (
    <Picker
      {...rest}
      label={t('cycle', 'Cycle')}
      value={value}
      onChange={onChange}
      none={t('no-cycle', 'No cycle')}
      options={data.map((cycle) => ({
        value: cycle.id,
        label: cycle.name || t('cycle-number', 'Cycle {{number}}', { number: cycle.number }),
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
        icon: <span className="size-2.5 shrink-0 rounded-full" style={{ background: tag.color }} />,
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
        label: t('points', '{{count}} points', { count: points }),
      }))}
    />
  );
};

export const DateField = ({
  value,
  onChange,
  placeholder,
  variant = 'ghost',
}: {
  value: Date | null;
  onChange: (date: Date | null) => void;
  placeholder: string;
  variant?: 'ghost' | 'outline';
}) => (
  <DatePicker
    value={value ?? undefined}
    onChange={(date) => onChange(date instanceof Date ? date : null)}
    placeholder={placeholder}
    variant={variant}
    clearable
    allowNull
    className="h-8 justify-start font-normal"
  />
);
