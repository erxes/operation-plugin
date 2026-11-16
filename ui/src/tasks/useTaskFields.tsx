import {
  IconAlertSquareRounded,
  IconCalendarCheck,
  IconCalendarDue,
  IconCalendarEvent,
  IconCalendarPlus,
  IconClipboard,
  IconHash,
  IconProgressCheck,
  IconRestore,
  IconSquareRotated,
  IconTags,
  IconUser,
  IconUserPlus,
} from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import type { TListFilterField } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useContactFields } from '../contacts/contactFields.ts';
import {
  usePriorityOptions,
  useProjectOptions,
  useStatusTypeOptions,
} from '../components/pickers.tsx';
import { orpc } from '../orpc.ts';

/** What the page fixes; a fixed field isn't offered. */
export type TaskScope = {
  teamId?: string;
  projectId?: string;
  cycleId?: string;
  /** "My tasks", assigned to me or created by me. */
  mine?: 'assigned' | 'created';
};

const choices = (options: { value: string; label: string }[]) =>
  options.map(({ value, label }) => ({ value, label }));

/** The tags, as a filter field's choices. */
export const useTagChoices = () => {
  const { data = [] } = useQuery(orpc.tags.list.queryOptions({ input: {} }));

  return data.map((tag) => ({ value: tag.id, label: tag.name }));
};

const useMilestoneChoices = (projectId: string | undefined) => {
  const { data } = useQuery({
    ...orpc.milestones.list.queryOptions({ input: { projectId: projectId ?? '', limit: 100 } }),
    enabled: Boolean(projectId),
  });

  return (data?.items ?? []).map((milestone) => ({ value: milestone.id, label: milestone.name }));
};

/**
 * The fields the tasks list's filter bar offers, as `subject.<column>` paths the API applies
 * (`api/src/modules/tasks/taskFilter.ts`). Project choices are the team's; milestones show on a
 * project's page.
 */
export const useTaskFields = ({ teamId, projectId, cycleId, mine }: TaskScope) => {
  const { t } = useTranslation('operation');
  const statuses = choices(useStatusTypeOptions());
  const priorities = choices(usePriorityOptions());
  const projects = choices(useProjectOptions(teamId));
  const milestones = useMilestoneChoices(projectId);
  const tags = useTagChoices();

  const fields: (TListFilterField | false)[] = [
    {
      path: 'subject.statusType',
      label: t('status', 'Status'),
      type: 'select',
      options: statuses,
      icon: IconProgressCheck,
    },
    {
      path: 'subject.priority',
      label: t('priority', 'Priority'),
      type: 'select',
      options: priorities,
      icon: IconAlertSquareRounded,
    },
    mine !== 'assigned' && {
      path: 'subject.assigneeId',
      label: t('assignee', 'Assignee'),
      type: 'member',
      icon: IconUser,
    },
    mine !== 'created' && {
      path: 'subject.createdBy',
      label: t('creator', 'Creator'),
      type: 'member',
      icon: IconUserPlus,
    },
    ...useContactFields(),
    !projectId &&
      Boolean(teamId) && {
        path: 'subject.projectId',
        label: t('project', 'Project'),
        type: 'select',
        options: projects,
        icon: IconClipboard,
      },
    Boolean(projectId) && {
      path: 'subject.milestoneId',
      label: t('milestone', 'Milestone'),
      type: 'select',
      options: milestones,
      icon: IconSquareRotated,
    },
    !cycleId && {
      path: 'subject.cycle',
      label: t('cycle', 'Cycle'),
      type: 'select',
      options: [
        { value: 'current', label: t('cycle-current', 'Current cycle') },
        { value: 'previous', label: t('cycle-previous', 'Previous cycle') },
        { value: 'upcoming', label: t('cycle-upcoming', 'Next cycle') },
        { value: 'none', label: t('no-cycle', 'No cycle') },
      ],
      icon: IconRestore,
    },
    {
      path: 'subject.tagIds',
      label: t('tags', 'Tags'),
      type: 'select',
      options: tags,
      icon: IconTags,
    },
    ...useAmountFields(),
  ];

  return fields.filter((field) => field !== false);
};

/** The estimate and the dates, with no choices to load. */
const useAmountFields = (): TListFilterField[] => {
  const { t } = useTranslation('operation');

  return [
    {
      path: 'subject.estimatePoint',
      label: t('estimate', 'Estimate'),
      type: 'number',
      icon: IconHash,
    },
    {
      path: 'subject.targetDate',
      label: t('due-date', 'Due date'),
      type: 'date',
      icon: IconCalendarDue,
    },
    {
      path: 'subject.startDate',
      label: t('start-date', 'Start date'),
      type: 'date',
      icon: IconCalendarEvent,
    },
    {
      path: 'subject.completedAt',
      label: t('completed', 'Completed'),
      type: 'date',
      icon: IconCalendarCheck,
    },
    {
      path: 'subject.createdAt',
      label: t('created', 'Created'),
      type: 'date',
      icon: IconCalendarPlus,
    },
  ];
};
