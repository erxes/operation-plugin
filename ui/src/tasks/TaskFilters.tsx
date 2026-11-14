import { IconAdjustmentsHorizontal, IconX } from '@tabler/icons-react';
import { Button, Select } from 'erxes-ui';
import { type ReactNode, type Ref, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SearchField } from '../components/ListFilters.tsx';
import { useDebounced } from '../lib/useDebounced.ts';
import { useWide } from '../lib/useWide.ts';
import { FilterFields, WhoToggle } from './FilterFields.tsx';
import {
  FILTER_KEYS,
  type SetTaskSearch,
  type TaskSearch,
  type TaskSearchKey,
} from './useTaskSearch.ts';

const SORTS = ['status', 'updated', 'created'] as const;

type Props = {
  search: TaskSearch;
  set: SetTaskSearch;
  /** Filters the page already fixes are hidden. */
  fixed: TaskSearchKey[];
  teamId: string | undefined;
  /** A project's page: its milestones filter. */
  projectId: string | undefined;
  /** "My tasks": offers assigned or created. */
  mine: boolean;
  searchRef: Ref<HTMLInputElement>;
  /** Shown at the right end of the bar: the list or board switch. */
  end?: ReactNode;
};

/** The filters a member picked (not the search, sort or fixed ones). */
export const activeFilters = (search: TaskSearch, fixed: TaskSearchKey[]) =>
  FILTER_KEYS.filter(
    // dueFrom and dueTo are one filter.
    (key) => key !== 'dueTo' && !fixed.includes(key) && search[key] !== undefined,
  ).length + (search.dueTo && !search.dueFrom ? 1 : 0);

/** Every filter and the search off; sort and "My tasks" scope stay. */
export const clearedSearch = Object.fromEntries(
  [...FILTER_KEYS, 'q'].map((key) => [key, null]),
) satisfies Partial<Record<TaskSearchKey, null>>;

const SortSelect = ({ search, set }: Pick<Props, 'search' | 'set'>) => {
  const { t } = useTranslation('operation');

  return (
    <Select
      value={search.sort ?? 'status'}
      onValueChange={(sort) =>
        set({ sort: SORTS.find((each) => each === sort && each !== 'status') ?? null })
      }
    >
      <Select.Trigger className="ml-auto h-8 w-auto min-w-32" aria-label={t('sort', 'Sort')}>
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

/** Typing waits a moment before it changes the address, and replaces the entry. */
const SearchBox = ({ search, set, searchRef }: Pick<Props, 'search' | 'set' | 'searchRef'>) => {
  const { t } = useTranslation('operation');
  const wide = useWide();
  const [text, setText] = useState(search.q ?? '');
  const [shown, setShown] = useState(search.q);
  const save = useDebounced((q: string) => set({ q: q || null }, { replace: true }), 300);

  // Clear filters or the back button changed the address: show what it says.
  if (search.q !== shown) {
    setShown(search.q);
    setText(search.q ?? '');
  }

  return (
    <SearchField
      label={t('search-tasks', 'Search tasks')}
      wide={wide}
      value={text}
      inputRef={searchRef}
      onChange={(next) => {
        setText(next);
        save(next);
      }}
    />
  );
};

/** Filters past the first four wait behind "More filters" on a wide screen. */
const MORE: TaskSearchKey[] = ['creator', 'milestone', 'cycle', 'tags', 'dueFrom'];

const isSet = (search: TaskSearch, key: TaskSearchKey) =>
  search[key] !== undefined || (key === 'dueFrom' && search.dueTo !== undefined);

export const TaskFilters = ({
  search,
  set,
  fixed,
  teamId,
  projectId,
  mine,
  searchRef,
  end,
}: Props) => {
  const { t } = useTranslation('operation');
  const wide = useWide();
  // On a phone the filters fold behind one button, so the list starts near the top.
  const [open, setOpen] = useState(false);
  const [more, setMore] = useState(false);
  const picked = activeFilters(search, fixed);
  const moreSet = MORE.some((key) => isSet(search, key));

  const hidden: TaskSearchKey[] = [
    ...fixed,
    // "My tasks" fixes the assignee (me), or the creator when it lists the ones I created.
    ...(mine ? [search.who === 'created' ? ('creator' as const) : ('assignee' as const)] : []),
    ...(wide && !more && !moreSet ? MORE : []),
  ];

  return (
    <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
      {mine && <WhoToggle search={search} set={set} />}
      <SearchBox search={search} set={set} searchRef={searchRef} />
      {!wide && (
        <Button
          variant="outline"
          size="lg"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          <IconAdjustmentsHorizontal />
          {picked
            ? t('filters-count', 'Filters ({{count}})', { count: picked })
            : t('filters', 'Filters')}
        </Button>
      )}
      {(wide || open) && (
        // On a phone the open filters start on their own line, below the search.
        <div className={wide ? 'contents' : 'flex w-full flex-wrap items-center gap-2'}>
          <FilterFields
            search={search}
            set={set}
            teamId={teamId}
            projectId={projectId}
            shows={(key) => !hidden.includes(key)}
          />
        </div>
      )}
      {wide && !moreSet && (
        <Button variant="ghost" size="lg" aria-expanded={more} onClick={() => setMore(!more)}>
          <IconAdjustmentsHorizontal />
          {more ? t('fewer-filters', 'Fewer filters') : t('more-filters', 'More filters')}
        </Button>
      )}
      {(picked > 0 || search.q) && (
        <Button variant="ghost" size="lg" onClick={() => set(clearedSearch)}>
          <IconX />
          {picked
            ? t('clear-filters-count', 'Clear filters ({{count}})', { count: picked })
            : t('clear-filters', 'Clear filters')}
        </Button>
      )}
      {(wide || open) && <SortSelect search={search} set={set} />}
      {end && <div className="ml-auto">{end}</div>}
    </div>
  );
};
