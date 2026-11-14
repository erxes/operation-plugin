import { DatePicker, Select, ToggleGroup } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { StatusTypeSelect } from '../components/ListFilters.tsx';
import { MemberPicker } from '../components/MemberPicker.tsx';
import {
  MilestonePicker,
  PriorityPicker,
  ProjectPicker,
  TagsPicker,
} from '../components/pickers.tsx';
import {
  dayOf,
  type SetTaskSearch,
  tagList,
  type TaskSearch,
  type TaskSearchKey,
} from './useTaskSearch.ts';

type FieldProps = {
  search: TaskSearch;
  set: SetTaskSearch;
  teamId: string | undefined;
  /** Fixed by a project's page; otherwise the one picked. */
  projectId: string | undefined;
  shows: (key: TaskSearchKey) => boolean;
};

/** A filter's "any" label, quiet like the pickers' empty text. */
const Muted = ({ children }: { children: string }) => (
  <span className="truncate text-muted-foreground">{children}</span>
);

const CYCLES = ['current', 'previous', 'upcoming', 'none'] as const;

const CycleSelect = ({ search, set }: Pick<FieldProps, 'search' | 'set'>) => {
  const { t } = useTranslation('operation');

  const labels = {
    current: t('cycle-current', 'Current cycle'),
    previous: t('cycle-previous', 'Previous cycle'),
    upcoming: t('cycle-upcoming', 'Next cycle'),
    none: t('no-cycle', 'No cycle'),
  };

  return (
    <Select
      value={search.cycle ?? 'any'}
      onValueChange={(next) => set({ cycle: CYCLES.find((cycle) => cycle === next) ?? null })}
    >
      <Select.Trigger className="h-8 w-auto min-w-32" aria-label={t('cycle', 'Cycle')}>
        <Select.Value />
      </Select.Trigger>
      <Select.Content>
        <Select.Item value="any">{t('any-cycle', 'Any cycle')}</Select.Item>
        {CYCLES.map((cycle) => (
          <Select.Item key={cycle} value={cycle}>
            {labels[cycle]}
          </Select.Item>
        ))}
      </Select.Content>
    </Select>
  );
};

/** Due between two days; either end can stay open. */
const DueRange = ({ search, set }: Pick<FieldProps, 'search' | 'set'>) => {
  const { t } = useTranslation('operation');

  return (
    <span className="w-auto">
      <DatePicker
        mode="range"
        variant="outline"
        value={{ from: search.dueFrom ?? null, to: search.dueTo ?? null }}
        placeholder={t('due-date', 'Due date')}
        displayFormat="MMM D"
        clearable
        clearLabel={t('clear-due-date', 'Clear due date')}
        onChange={(range) => {
          const picked = range && !Array.isArray(range) && !(range instanceof Date) ? range : null;

          set({
            dueFrom: picked?.from ? dayOf(picked.from) : null,
            dueTo: picked?.to ? dayOf(picked.to) : null,
          });
        }}
      />
    </span>
  );
};

/** On "My tasks": assigned to me, or created by me. */
export const WhoToggle = ({ search, set }: Pick<FieldProps, 'search' | 'set'>) => {
  const { t } = useTranslation('operation');

  return (
    <ToggleGroup
      variant="outline"
      size="sm"
      aria-label={t('my-tasks-scope', 'Which tasks')}
      value={[search.who ?? 'assigned']}
      onValueChange={([who]) =>
        who && set({ who: who === 'created' ? 'created' : null, creator: null, assignee: null })
      }
    >
      <ToggleGroup.Item value="assigned">{t('assigned-to-me', 'Assigned')}</ToggleGroup.Item>
      <ToggleGroup.Item value="created">{t('created-by-me', 'Created')}</ToggleGroup.Item>
    </ToggleGroup>
  );
};

/** Every filter the page doesn't fix, in the order members reach for them. */
export const FilterFields = ({ search, set, teamId, projectId, shows }: FieldProps) => {
  const { t } = useTranslation('operation');

  const project =
    projectId ?? (search.project && search.project !== 'none' ? search.project : undefined);

  return (
    <>
      {shows('status') && (
        <StatusTypeSelect value={search.status} onChange={(status) => set({ status })} />
      )}
      {shows('priority') && (
        <PriorityPicker
          variant="outline"
          className="w-auto max-w-48"
          value={search.priority ?? null}
          none={t('any-priority', 'Any priority')}
          onChange={(priority) => set({ priority })}
        />
      )}
      {shows('assignee') && (
        <MemberPicker
          variant="outline"
          className="w-auto max-w-48"
          teamIds={teamId ? [teamId] : undefined}
          value={search.assignee}
          none={t('anyone', 'Anyone')}
          onChange={(assignee) => set({ assignee })}
        />
      )}
      {shows('creator') && (
        <MemberPicker
          variant="outline"
          className="w-auto max-w-48"
          label={t('creator', 'Creator')}
          teamIds={teamId ? [teamId] : undefined}
          value={search.creator}
          none={t('any-creator', 'Any creator')}
          onChange={(creator) => set({ creator })}
        />
      )}
      {shows('project') && teamId && (
        <ProjectPicker
          variant="outline"
          className="w-auto max-w-48"
          teamId={teamId}
          value={search.project ?? null}
          display={search.project ? undefined : <Muted>{t('any-project', 'Any project')}</Muted>}
          onChange={(next) => set({ project: next, milestone: null })}
        />
      )}
      {shows('milestone') && project && (
        <MilestonePicker
          variant="outline"
          className="w-auto max-w-48"
          projectId={project}
          value={search.milestone ?? null}
          display={
            search.milestone ? undefined : <Muted>{t('any-milestone', 'Any milestone')}</Muted>
          }
          onChange={(milestone) => set({ milestone })}
        />
      )}
      {shows('cycle') && <CycleSelect search={search} set={set} />}
      {shows('tags') && (
        <TagsPicker
          variant="outline"
          className="w-auto max-w-48"
          values={tagList(search.tags)}
          onChange={(ids) => set({ tags: ids.length ? ids.join(',') : null })}
        />
      )}
      {shows('dueFrom') && <DueRange search={search} set={set} />}
    </>
  );
};
