import { IconAdjustmentsHorizontal, IconX } from '@tabler/icons-react';
import { Button, Select } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SearchField, StatusTypeSelect } from '../components/ListFilters.tsx';
import { MemberPicker } from '../components/MemberPicker.tsx';
import { PriorityPicker, ProjectPicker } from '../components/pickers.tsx';
import type { TaskFilter } from '../lib/types.ts';
import { useWide } from '../lib/useWide.ts';

const SORTS = ['status', 'updated', 'created'] as const;

type Props = {
  filter: TaskFilter;
  onChange: (filter: TaskFilter) => void;
  /** Filters the page already fixes are hidden. */
  fixed: (keyof TaskFilter)[];
};

/** The fields a member sets; `fixed` ones come from the page. */
const activeFilters = (filter: TaskFilter, fixed: (keyof TaskFilter)[]) =>
  (['search', 'statusType', 'priority', 'assigneeId', 'projectId'] as const).filter(
    (key) => !fixed.includes(key) && filter[key] !== undefined && filter[key] !== '',
  );

export const isFiltered = (filter: TaskFilter, fixed: (keyof TaskFilter)[]) =>
  activeFilters(filter, fixed).length > 0;

const SortSelect = ({
  value,
  onChange,
}: {
  value: TaskFilter['sort'];
  onChange: (sort: TaskFilter['sort']) => void;
}) => {
  const { t } = useTranslation('operation');

  return (
    <Select
      value={value ?? 'status'}
      onValueChange={(sort) => onChange(SORTS.find((candidate) => candidate === sort))}
    >
      <Select.Trigger className="h-8 w-auto min-w-32 ml-auto" aria-label={t('sort', 'Sort')}>
        <Select.Value />
      </Select.Trigger>
      <Select.Content>
        <Select.Item value="status">{t('sort-status', 'By status')}</Select.Item>
        <Select.Item value="updated">{t('sort-updated', 'Recently updated')}</Select.Item>
        <Select.Item value="created">{t('sort-created', 'Newest')}</Select.Item>
      </Select.Content>
    </Select>
  );
};

/** `filter` without what the member set; `fixed` ones stay. */
const cleared = (filter: TaskFilter, fixed: (keyof TaskFilter)[]): TaskFilter => ({
  ...filter,
  search: undefined,
  statusType: undefined,
  priority: undefined,
  assigneeId: fixed.includes('assigneeId') ? filter.assigneeId : undefined,
  projectId: fixed.includes('projectId') ? filter.projectId : undefined,
});

/** On a phone, shows or hides the filters; the label counts the ones picked. */
const FiltersToggle = ({
  open,
  picked,
  onToggle,
}: {
  open: boolean;
  picked: number;
  onToggle: () => void;
}) => {
  const { t } = useTranslation('operation');

  return (
    <Button variant="outline" size="sm" className="h-8" aria-expanded={open} onClick={onToggle}>
      <IconAdjustmentsHorizontal />
      {picked
        ? t('filters-count', 'Filters ({{count}})', { count: picked })
        : t('filters', 'Filters')}
    </Button>
  );
};

export const TaskFilters = ({ filter, onChange, fixed }: Props) => {
  const { t } = useTranslation('operation');
  const set = (changes: Partial<TaskFilter>) => onChange({ ...filter, ...changes });
  const wide = useWide();
  // On a phone the filters fold behind one button, so the list starts near the top.
  const [open, setOpen] = useState(false);
  const shows = (key: keyof TaskFilter) => !fixed.includes(key) && (wide || open);
  const picked = activeFilters(filter, fixed).filter((key) => key !== 'search').length;

  return (
    <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
      <SearchField
        label={t('search-tasks', 'Search tasks')}
        wide={wide}
        value={filter.search ?? ''}
        onChange={(search) => set({ search: search || undefined })}
      />
      {!wide && (
        <FiltersToggle open={open} picked={picked} onToggle={() => setOpen((value) => !value)} />
      )}
      {shows('statusType') && (
        <StatusTypeSelect
          value={filter.statusType}
          onChange={(statusType) => set({ statusType })}
        />
      )}
      {shows('priority') && (
        <PriorityPicker
          variant="outline"
          className="max-w-48"
          value={filter.priority ?? null}
          none={t('any-priority', 'Any priority')}
          onChange={(priority) => set({ priority: priority ?? undefined })}
        />
      )}
      {shows('assigneeId') && (
        <MemberPicker
          variant="outline"
          className="max-w-48"
          teamIds={filter.teamId ? [filter.teamId] : undefined}
          value={filter.assigneeId === 'none' ? null : filter.assigneeId}
          none={t('anyone', 'Anyone')}
          onChange={(assigneeId) => set({ assigneeId: assigneeId ?? undefined })}
        />
      )}
      {shows('projectId') && filter.teamId && (
        <ProjectPicker
          variant="outline"
          className="max-w-48"
          teamId={filter.teamId}
          value={filter.projectId === 'none' ? null : (filter.projectId ?? null)}
          onChange={(projectId) => set({ projectId: projectId ?? undefined })}
        />
      )}
      {(wide || open) && (
        <SortSelect value={filter.sort} onChange={(next) => set({ sort: next })} />
      )}
      {isFiltered(filter, fixed) && (
        <Button variant="ghost" size="sm" onClick={() => onChange(cleared(filter, fixed))}>
          <IconX />
          {t('clear', 'Clear')}
        </Button>
      )}
    </div>
  );
};
