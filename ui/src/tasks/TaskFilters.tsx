import { IconSearch, IconX } from '@tabler/icons-react';
import { Button, Input, Select } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { MemberPicker, PriorityPicker, ProjectPicker } from '../components/pickers.tsx';
import { STATUS_TYPE_LABELS, STATUS_TYPE_ORDER, type TaskFilter } from '../lib/types.ts';

const SORTS = ['status', 'updated', 'created'] as const;

type Props = {
  filter: TaskFilter;
  onChange: (filter: TaskFilter) => void;
  /** Filters the page already fixes are hidden. */
  fixed: (keyof TaskFilter)[];
};

/** The fields a member sets; `fixed` ones come from the page. */
export const isFiltered = (filter: TaskFilter, fixed: (keyof TaskFilter)[]) =>
  (['search', 'statusType', 'priority', 'assigneeId', 'projectId'] as const).some(
    (key) => !fixed.includes(key) && filter[key] !== undefined && filter[key] !== '',
  );

export const TaskFilters = ({ filter, onChange, fixed }: Props) => {
  const { t } = useTranslation('operation');
  const set = (changes: Partial<TaskFilter>) => onChange({ ...filter, ...changes });
  const shows = (key: keyof TaskFilter) => !fixed.includes(key);

  return (
    <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
      <label className="relative w-full sm:w-48">
        <span className="sr-only">{t('search-tasks', 'Search tasks')}</span>
        <IconSearch
          className="pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <Input
          type="search"
          className="h-8 pl-8"
          placeholder={t('search-tasks', 'Search tasks')}
          value={filter.search ?? ''}
          onChange={(event) => set({ search: event.target.value || undefined })}
        />
      </label>
      {shows('statusType') && (
        <Select
          value={filter.statusType ? String(filter.statusType) : 'all'}
          onValueChange={(value) =>
            set({ statusType: value === 'all' ? undefined : Number(value) })
          }
        >
          <Select.Trigger className="h-8 w-auto min-w-32" aria-label={t('status', 'Status')}>
            <Select.Value />
          </Select.Trigger>
          <Select.Content>
            <Select.Item value="all">{t('any-status', 'Any status')}</Select.Item>
            {STATUS_TYPE_ORDER.map((type) => {
              const [key, english] = STATUS_TYPE_LABELS[type] ?? ['', ''];

              return (
                <Select.Item key={type} value={String(type)}>
                  {t(key, english)}
                </Select.Item>
              );
            })}
          </Select.Content>
        </Select>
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
      <Select
        value={filter.sort ?? 'status'}
        onValueChange={(sort) => set({ sort: SORTS.find((candidate) => candidate === sort) })}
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
      {isFiltered(filter, fixed) && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() =>
            onChange({
              ...filter,
              search: undefined,
              statusType: undefined,
              priority: undefined,
              assigneeId: fixed.includes('assigneeId') ? filter.assigneeId : undefined,
              projectId: fixed.includes('projectId') ? filter.projectId : undefined,
            })
          }
        >
          <IconX />
          {t('clear', 'Clear')}
        </Button>
      )}
    </div>
  );
};
