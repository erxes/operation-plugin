import { IconCalendarEvent, IconSearch } from '@tabler/icons-react';
import {
  Combobox,
  Command,
  DatePicker,
  Filter,
  isUndefinedOrNull,
  Skeleton,
  useFilterContext,
  useFormat,
  useScopedHotkeys,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { PickerList } from '../components/Picker.tsx';
import { type Choice, useFilterChoices } from './useFilterChoices.tsx';
import { TASKS_SCOPE } from './useTaskKeys.ts';
import type { Total } from './useTasks.ts';
import {
  dayOf,
  type SetTaskSearch,
  tagList,
  type TaskSearch,
  type TaskSearchKey,
} from './useTaskSearch.ts';

const FILTER_ID = 'operation-tasks-filter';

export type FilterProps = {
  search: TaskSearch;
  set: SetTaskSearch;
  /** Filters the page fixes, such as its project, are not offered. */
  hidden: TaskSearchKey[];
  teamId: string | undefined;
  projectId: string | undefined;
  /** How many tasks match; undefined while loading. */
  total: Total | undefined;
};

/** A list filter's own view: pick one value (or several, for tags). */
const ChoiceView = ({
  choice,
  search,
  set,
}: { choice: Choice } & Pick<FilterProps, 'search' | 'set'>) => {
  const { setOpen } = useFilterContext();
  const value = search[choice.key];

  const picked = choice.multi
    ? tagList(value === null ? null : String(value))
    : [String(value ?? '')];

  const pick = (next: string) => {
    if (choice.key === 'priority' || choice.key === 'status') {
      set({ [choice.key]: Number(next) });
    } else if (choice.key === 'project') {
      set({ project: next, milestone: null });
    } else if (!choice.multi) {
      set({ [choice.key]: next });
    }

    if (!choice.multi) {
      setOpen(false);

      return;
    }

    const values = picked.includes(next)
      ? picked.filter((each) => each !== next)
      : [...picked, next];

    set({ [choice.key]: values.length ? values.join(',') : null });
  };

  return (
    <PickerList
      options={choice.options}
      onSearch={choice.onSearch}
      loading={choice.loading}
      selected={(candidate) => picked.includes(candidate)}
      onSelect={pick}
    />
  );
};

/** Due between two days; either end can stay open. */
const DueView = ({ search, set }: Pick<FilterProps, 'search' | 'set'>) => {
  const { t } = useTranslation('operation');

  return (
    <DatePicker
      inline
      mode="range"
      value={{ from: search.dueFrom ?? null, to: search.dueTo ?? null }}
      placeholder={t('due-date', 'Due date')}
      clearable
      onChange={(range) => {
        const picked = range && !Array.isArray(range) && !(range instanceof Date) ? range : null;

        set({
          dueFrom: picked?.from ? dayOf(picked.from) : null,
          dueTo: picked?.to ? dayOf(picked.to) : null,
        });
      }}
    />
  );
};

/** A chip's value: opens its view again. */
const BarValue = ({ filterKey, children }: { filterKey: string; children: string }) => {
  const { setOpen, setView } = useFilterContext();

  return (
    <Filter.BarButton
      onClick={() => {
        setOpen(true);
        setView(filterKey);
      }}
    >
      {children}
    </Filter.BarButton>
  );
};

/** `F` opens the filter menu, `/` the search. */
const FilterKeys = () => {
  const { setOpen, setDialogView, setOpenDialog } = useFilterContext();

  useScopedHotkeys('f', () => setOpen(true), TASKS_SCOPE);
  useScopedHotkeys(
    'slash',
    () => {
      setDialogView('q');
      setOpenDialog(true);
    },
    TASKS_SCOPE,
  );

  return null;
};

const RecordsFound = ({ total }: { total: Total | undefined }) => {
  const { t } = useTranslation('operation');
  const format = useFormat();

  return isUndefinedOrNull(total) ? (
    <Skeleton className="h-4 w-20" />
  ) : (
    <span className="whitespace-nowrap px-2 text-sm font-medium text-muted-foreground">
      {t('tasks-found', '{{total}} records found', {
        count: total.count,
        total: format.count(total.count, total.capped),
      })}
    </span>
  );
};

/** The Filter button's menu: search, each list filter, the due range. */
const FilterMenu = ({
  choices,
  search,
  set,
}: { choices: Choice[] } & Pick<FilterProps, 'search' | 'set'>) => {
  const { t } = useTranslation('operation');

  const filtered = Boolean(
    search.q ||
    search.dueFrom ||
    search.dueTo ||
    choices.some((choice) => search[choice.key] !== null),
  );

  return (
    <>
      <Filter.Popover scope="operation-tasks">
        <Filter.Trigger isFiltered={filtered} />
        <Combobox.Content>
          <Filter.View>
            <Command>
              <Filter.CommandInput
                placeholder={t('filter', 'Filter')}
                variant="secondary"
                focusOnMount
              />
              <Command.List>
                <Filter.Item value="q" inDialog>
                  <IconSearch />
                  {t('search', 'Search')}
                </Filter.Item>
                <Command.Separator />
                {choices.map(({ key, icon: ChoiceIcon, label }) => (
                  <Filter.Item key={key} value={key}>
                    <ChoiceIcon />
                    {label}
                  </Filter.Item>
                ))}
                <Command.Separator />
                <Command.Group heading={t('dates', 'Dates')}>
                  <Filter.Item value="due">
                    <IconCalendarEvent />
                    {t('due-date', 'Due date')}
                  </Filter.Item>
                </Command.Group>
              </Command.List>
            </Command>
          </Filter.View>
          {choices.map((choice) => (
            <Filter.View key={choice.key} filterKey={choice.key}>
              <ChoiceView choice={choice} search={search} set={set} />
            </Filter.View>
          ))}
          <Filter.View filterKey="due">
            <DueView search={search} set={set} />
          </Filter.View>
        </Combobox.Content>
      </Filter.Popover>
      <Filter.Dialog>
        <Filter.View filterKey="q" inDialog>
          <Filter.DialogStringView filterKey="q" label={t('search', 'Search')} />
        </Filter.View>
      </Filter.Dialog>
    </>
  );
};

/** The Filter menu (`F`), each picked filter as a chip, and how many tasks match. */
export const TasksFilter = ({ search, set, hidden, teamId, projectId, total }: FilterProps) => {
  const { t } = useTranslation('operation');
  const format = useFormat();

  const choices = useFilterChoices({ search, teamId, projectId }).filter(
    (choice) =>
      !hidden.includes(choice.key) &&
      (choice.key !== 'project' || teamId) &&
      (choice.key !== 'milestone' || projectId || search.project),
  );

  const due = [search.dueFrom, search.dueTo].map((day) =>
    day ? format.date(new Date(`${day}T00:00:00`), 'MMM d') : '…',
  );

  return (
    <Filter id={FILTER_ID}>
      <FilterKeys />
      <Filter.Bar>
        <FilterMenu choices={choices} search={search} set={set} />
        <Filter.BarItem queryKey="q">
          <Filter.BarName>
            <IconSearch />
            {t('search', 'Search')}
          </Filter.BarName>
          <Filter.BarButton filterKey="q" inDialog>
            {search.q}
          </Filter.BarButton>
        </Filter.BarItem>
        {choices.map(({ key, icon: ChoiceIcon, label, shown }) => (
          <Filter.BarItem key={key} queryKey={key}>
            <Filter.BarName>
              <ChoiceIcon />
              {label}
            </Filter.BarName>
            <BarValue filterKey={key}>{shown}</BarValue>
          </Filter.BarItem>
        ))}
        {(search.dueFrom || search.dueTo) && (
          // A chip as Filter.BarItem draws it, whose close clears both ends of the range.
          <div className="flex h-7 items-stretch gap-px rounded bg-muted text-sm font-medium shadow-xs">
            <Filter.BarName>
              <IconCalendarEvent />
              {t('due-date', 'Due date')}
            </Filter.BarName>
            <BarValue filterKey="due">{due.join(' – ')}</BarValue>
            <Filter.BarClose
              filterKey="dueTo"
              aria-label={t('clear-due-date', 'Clear due date')}
              onClick={() => set({ dueFrom: null, dueTo: null })}
            />
          </div>
        )}
        <RecordsFound total={total} />
      </Filter.Bar>
    </Filter>
  );
};
