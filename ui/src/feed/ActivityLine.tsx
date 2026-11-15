import { type formatter, useFormat } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { MemberAvatar } from '../components/MemberAvatar.tsx';
import { type Member, memberName } from '../lib/members.ts';
import {
  PRIORITIES,
  STATUS_TYPE_LABELS,
  type Activity,
  type Status,
  type Team,
} from '../lib/types.ts';

type TFunction = ReturnType<typeof useTranslation>['t'];

type Format = ReturnType<typeof formatter>;

export type Lookups = {
  members: Map<string, Member>;
  statuses: Map<string, Status>;
  teams: Map<string, Team>;
  projects: Map<string, string>;
  cycles: Map<string, string>;
};

const valueOf = (
  t: TFunction,
  format: Format,
  module: string,
  value: string | null | undefined,
  { members, statuses, teams, projects, cycles }: Lookups,
) => {
  if (value === null || value === undefined || value === '') return null;

  switch (module) {
    case 'STATUS': {
      // A task's status is an id; a project's is a status type.
      const status = statuses.get(value);
      const label = STATUS_TYPE_LABELS[Number(value)];

      return status?.name ?? (label ? t(label[0], label[1]) : null);
    }

    case 'ASSIGNEE':
    case 'LEAD':
      return memberName(members.get(value)) || null;
    case 'TEAM':
      return teams.get(value)?.name ?? null;
    case 'PROJECT':
      return projects.get(value) ?? t('unavailable-project', 'Unavailable project');
    case 'CYCLE':
      return cycles.get(value) ?? t('unavailable-cycle', 'Unavailable cycle');
    case 'PRIORITY': {
      const priority = PRIORITIES.find(([number]) => String(number) === value);

      return priority ? t(priority[1], priority[2]) : null;
    }

    case 'START_DATE':
    case 'END_DATE':
      return format.date(value);
    case 'NAME':
    case 'ESTIMATE_POINT':
    case 'MILESTONE':
      return value;
    default:
      return null;
  }
};

const FIELDS: Record<string, [key: string, english: string]> = {
  NAME: ['field-name', 'the name'],
  STATUS: ['field-status', 'the status'],
  ASSIGNEE: ['field-assignee', 'the assignee'],
  LEAD: ['field-lead', 'the lead'],
  PRIORITY: ['field-priority', 'the priority'],
  TEAM: ['field-team', 'the team'],
  START_DATE: ['field-start-date', 'the start date'],
  END_DATE: ['field-due-date', 'the due date'],
  ESTIMATE_POINT: ['field-estimate', 'the estimate'],
  PROJECT: ['field-project', 'the project'],
  CYCLE: ['field-cycle', 'the cycle'],
};

/** One sentence: "Bold changed the status from Todo to Done". */
const sentence = (t: TFunction, format: Format, activity: Activity, lookups: Lookups) => {
  const { module, action, metadata } = activity;
  const next = valueOf(t, format, module, metadata.newValue, lookups);
  const previous = valueOf(t, format, module, metadata.previousValue, lookups);

  switch (module) {
    case 'NOTE':
      return t('activity-note', 'left a note');
    case 'CONVERT':
      return t('activity-converted', 'converted a task into this project');
    case 'TRIAGE_ACCEPTANCE':
      return t('activity-triage-accepted', 'accepted this from triage');
    case 'MILESTONE':
      return action === 'REMOVED'
        ? t('activity-milestone-removed', 'removed milestone {{name}}', { name: next ?? previous })
        : t('activity-milestone-added', 'added milestone {{name}}', { name: next ?? previous });
    case 'TEAM':
      if (action === 'CREATED')
        return t('activity-team-added', 'added team {{name}}', { name: next });

      if (action === 'REMOVED') {
        return t('activity-team-removed', 'removed team {{name}}', { name: previous ?? next });
      }
  }

  const [key, english] = FIELDS[module] ?? ['field-other', 'a field'];
  const field = t(key, english);

  if (next && previous) {
    return t('activity-changed-from-to', 'changed {{field}} from {{previous}} to {{next}}', {
      field,
      previous,
      next,
    });
  }

  if (next) return t('activity-set', 'set {{field}} to {{next}}', { field, next });

  if (metadata.newValue === null && metadata.previousValue) {
    return t('activity-cleared', 'cleared {{field}}', { field });
  }

  return t('activity-changed', 'changed {{field}}', { field });
};

export const ActivityLine = ({ activity, lookups }: { activity: Activity; lookups: Lookups }) => {
  const { t } = useTranslation('operation');
  const format = useFormat();
  const actor = activity.createdBy ? lookups.members.get(activity.createdBy) : undefined;

  const actorName =
    activity.createdBy === 'system'
      ? t('operation', 'Operation')
      : memberName(actor) || t('someone', 'Someone');

  return (
    <li className="flex items-start gap-2 py-1.5 text-xs text-muted-foreground">
      <MemberAvatar member={actor} />
      <p className="min-w-0 flex-1">
        <span className="font-medium text-foreground">{actorName}</span>{' '}
        {sentence(t, format, activity, lookups)}
      </p>
      <time className="shrink-0 tabular-nums" dateTime={new Date(activity.createdAt).toISOString()}>
        {format.dateTime(activity.createdAt)}
      </time>
    </li>
  );
};
