import {
  IconAlertSquareRounded,
  IconCalendarPlus,
  IconCalendarTime,
  IconLetterCase,
  IconTags,
  IconUserPlus,
} from '@tabler/icons-react';
import type { TListFilterField } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useContactFields } from '@/contacts/contactFields.ts';
import { usePriorityOptions } from '~/components/pickers.tsx';
import { useTagChoices } from '@/tasks/useTaskFields.tsx';

/**
 * The fields the triage list's filter bar offers, as `subject.<column>` paths the API applies
 * to tasks (`api/src/modules/tasks/taskFilter.ts`).
 */
export const useTriageFields = (): TListFilterField[] => {
  const { t } = useTranslation('operation');
  const priorities = usePriorityOptions().map(({ value, label }) => ({ value, label }));
  const tags = useTagChoices();

  return [
    { path: 'subject.name', label: t('name', 'Name'), type: 'text', icon: IconLetterCase },
    {
      path: 'subject.priority',
      label: t('priority', 'Priority'),
      type: 'select',
      options: priorities,
      icon: IconAlertSquareRounded,
    },
    {
      path: 'subject.createdBy',
      label: t('requested-by-label', 'Requested by'),
      type: 'member',
      icon: IconUserPlus,
    },
    ...useContactFields(),
    {
      path: 'subject.tagIds',
      label: t('tags', 'Tags'),
      type: 'select',
      options: tags,
      icon: IconTags,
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
};
