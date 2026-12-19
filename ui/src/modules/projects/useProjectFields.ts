import {
  IconActivityHeartbeat,
  IconAlertSquareRounded,
  IconCalendarDue,
  IconCalendarEvent,
  IconCalendarPlus,
  IconCalendarTime,
  IconLetterCase,
  IconProgressCheck,
  IconTags,
  IconUser,
  IconUsers,
  IconUsersGroup,
} from '@tabler/icons-react';
import type { TListFilterField } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useContactFields } from '@/contacts/contactFields.ts';
import { usePriorityOptions } from '~/components/pickers.tsx';
import { useHealthOptions, useProjectStatusOptions } from '~/components/projectPickers.tsx';
import { useTagChoices } from '@/tasks/useTaskFields.tsx';
import { useTeamsById } from '@/tasks/useTasks.ts';

const choices = (options: { value: string; label: string }[]) =>
  options.map(({ value, label }) => ({ value, label }));

/**
 * The fields the projects list's filter bar offers, as `subject.<column>` paths the API applies
 * (`api/src/modules/projects/projectFilter.ts`). A team's page fixes the team, so it has no team
 * field.
 */
export const useProjectFields = (teamId: string | undefined): TListFilterField[] => {
  const { t } = useTranslation('operation');
  const statuses = choices(useProjectStatusOptions());
  const healths = choices(useHealthOptions());
  const priorities = choices(usePriorityOptions());
  const teams = [...useTeamsById().values()].map((team) => ({ value: team.id, label: team.name }));
  const tags = useTagChoices();

  const fields: (TListFilterField | false)[] = [
    { path: 'subject.name', label: t('name', 'Name'), type: 'text', icon: IconLetterCase },
    {
      path: 'subject.status',
      label: t('status', 'Status'),
      type: 'select',
      options: statuses,
      icon: IconProgressCheck,
    },
    {
      path: 'subject.health',
      label: t('health', 'Health'),
      type: 'select',
      options: healths,
      icon: IconActivityHeartbeat,
    },
    {
      path: 'subject.priority',
      label: t('priority', 'Priority'),
      type: 'select',
      options: priorities,
      icon: IconAlertSquareRounded,
    },
    { path: 'subject.leadId', label: t('lead', 'Lead'), type: 'member', icon: IconUser },
    { path: 'subject.memberIds', label: t('members', 'Members'), type: 'member', icon: IconUsers },
    ...useContactFields(),
    !teamId && {
      path: 'subject.teamIds',
      label: t('teams', 'Teams'),
      type: 'select',
      options: teams,
      icon: IconUsersGroup,
    },
    {
      path: 'subject.tagIds',
      label: t('tags', 'Tags'),
      type: 'select',
      options: tags,
      icon: IconTags,
    },
    {
      path: 'subject.startDate',
      label: t('start-date', 'Start date'),
      type: 'date',
      icon: IconCalendarEvent,
    },
    {
      path: 'subject.targetDate',
      label: t('target-date', 'Target date'),
      type: 'date',
      icon: IconCalendarDue,
    },
    {
      path: 'subject.createdAt',
      label: t('created', 'Created'),
      type: 'date',
      icon: IconCalendarPlus,
    },
    {
      path: 'subject.updatedAt',
      label: t('updated', 'Updated'),
      type: 'date',
      icon: IconCalendarTime,
    },
  ];

  return fields.filter((field) => field !== false);
};
