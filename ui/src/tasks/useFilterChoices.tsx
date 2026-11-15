import {
  type Icon,
  IconAlertSquareRounded,
  IconClipboard,
  IconProgressCheck,
  IconRestore,
  IconSquareRotated,
  IconTags,
  IconUser,
  IconUserPlus,
} from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ColorMark } from '../components/ColorMark.tsx';
import { useMemberOptions } from '../components/MemberPicker.tsx';
import type { PickerOption } from '../components/Picker.tsx';
import {
  usePriorityOptions,
  useProjectOptions,
  useStatusTypeOptions,
} from '../components/pickers.tsx';
import { memberName } from '../lib/members.ts';
import { orpc } from '../orpc.ts';
import type { TaskSearch } from './useTaskSearch.ts';

/** The filters picked from a list; search and the due range have their own views. */
type ChoiceKey =
  | 'assignee'
  | 'creator'
  | 'priority'
  | 'status'
  | 'cycle'
  | 'tags'
  | 'project'
  | 'milestone';

export type Choice = {
  key: ChoiceKey;
  label: string;
  icon: Icon;
  options: PickerOption[];
  /** Several values, comma separated in the address. */
  multi?: boolean;
  onSearch?: (search: string) => void;
  loading?: boolean;
  /** What the bar shows for the address's value. */
  shown: string;
};

const useCycleOptions = () => {
  const { t } = useTranslation('operation');

  return [
    { value: 'current', label: t('cycle-current', 'Current cycle') },
    { value: 'previous', label: t('cycle-previous', 'Previous cycle') },
    { value: 'upcoming', label: t('cycle-upcoming', 'Next cycle') },
    { value: 'none', label: t('no-cycle', 'No cycle') },
  ];
};

const useTagOptions = () => {
  const { data = [] } = useQuery(orpc.tags.list.queryOptions({ input: {} }));

  return data.map((tag) => ({
    value: tag.id,
    label: tag.name,
    icon: <ColorMark className="size-2.5 shrink-0 rounded-full" color={tag.color} />,
  }));
};

const useMilestoneOptions = (projectId: string | undefined) => {
  const { data } = useQuery({
    ...orpc.milestones.list.queryOptions({ input: { projectId: projectId ?? '', limit: 100 } }),
    enabled: Boolean(projectId),
  });

  return (data?.items ?? []).map((milestone) => ({ value: milestone.id, label: milestone.name }));
};

/** The labels of `value`'s comma separated choices. */
const labelsOf = (options: PickerOption[], value: string | number | null) =>
  String(value ?? '')
    .split(',')
    .map((each) => options.find((option) => option.value === each)?.label ?? '')
    .filter(Boolean)
    .join(', ');

/** Each list filter with its choices: members of the team (or anyone), and so on. */
export const useFilterChoices = ({
  search,
  teamId,
  projectId,
}: {
  search: TaskSearch;
  teamId: string | undefined;
  projectId: string | undefined;
}): Choice[] => {
  const { t } = useTranslation('operation');
  const teamIds = teamId ? [teamId] : undefined;
  const assignees = useMemberOptions(teamIds, search.assignee);
  const creators = useMemberOptions(teamIds, search.creator);

  const project =
    projectId ?? (search.project !== 'none' ? (search.project ?? undefined) : undefined);

  const lists: (Omit<Choice, 'shown'> & { fallback?: string })[] = [
    {
      key: 'assignee',
      label: t('assignee', 'Assignee'),
      icon: IconUser,
      ...assignees,
      fallback: assignees.current && memberName(assignees.current),
    },
    {
      key: 'creator',
      label: t('creator', 'Creator'),
      icon: IconUserPlus,
      ...creators,
      fallback: creators.current && memberName(creators.current),
    },
    {
      key: 'priority',
      label: t('priority', 'Priority'),
      icon: IconAlertSquareRounded,
      options: usePriorityOptions(),
    },
    {
      key: 'status',
      label: t('status', 'Status'),
      icon: IconProgressCheck,
      options: useStatusTypeOptions(),
    },
    { key: 'cycle', label: t('cycle', 'Cycle'), icon: IconRestore, options: useCycleOptions() },
    {
      key: 'tags',
      label: t('tags', 'Tags'),
      icon: IconTags,
      options: useTagOptions(),
      multi: true,
    },
    {
      key: 'project',
      label: t('project', 'Project'),
      icon: IconClipboard,
      options: useProjectOptions(teamId, search.project),
    },
    {
      key: 'milestone',
      label: t('milestone', 'Milestone'),
      icon: IconSquareRotated,
      options: useMilestoneOptions(project),
    },
  ];

  return lists.map(({ fallback, ...list }) => ({
    ...list,
    shown: labelsOf(list.options, search[list.key]) || fallback || '',
  }));
};
