import {
  IconAlertSquareRounded,
  IconChevronLeft,
  IconClipboard,
  IconProgressCheck,
  IconRepeat,
  IconTrash,
  IconArchive,
  IconUser,
  IconUserCircle,
} from '@tabler/icons-react';
import { Button, Command, CommandBar, Popover, Separator } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useTeamMemberOptions } from '~/components/MemberPicker.tsx';
import { type PickerOption, PickerList } from '~/components/Picker.tsx';
import {
  usePriorityOptions,
  useProjectOptions,
  useStatusOptions,
  useStatusTypeOptions,
} from '~/components/pickers.tsx';
import { useMe } from '~/lib/me.ts';
import type { Task } from '~/lib/types.ts';
import { useBulkArchive } from './useBulkArchive.ts';
import { useBulkRemove } from './useBulkRemove.ts';
import { type BulkJob, useBulkUpdate } from './useTaskChanges.ts';
import { useTeamStatuses } from './useTasks.ts';

type Page = 'main' | 'assignee' | 'status' | 'priority' | 'project';

/** A list of choices inside the Actions menu, with the way back. */
const SubPage = ({
  options,
  onSelect,
  onBack,
  ...list
}: {
  options: PickerOption[];
  onSelect: (value: string) => void;
  onBack: () => void;
  onSearch?: (search: string) => void;
  loading?: boolean;
}) => {
  const { t } = useTranslation('operation');

  return (
    <>
      <Button variant="ghost" className="w-full justify-start" onClick={onBack}>
        <IconChevronLeft />
        {t('back', 'Back')}
      </Button>
      <PickerList {...list} options={options} selected={() => false} onSelect={onSelect} />
    </>
  );
};

/**
 * A status for the selection: one team's, or a type that each team maps to
 * its first status of that type.
 */
const useStatusJobs = (tasks: Task[], teamIds: string[]) => {
  const statuses = useTeamStatuses(teamIds);

  return (value: string): BulkJob[] => {
    if (teamIds.length === 1) {
      const status = statuses.get(teamIds[0] ?? '')?.find((each) => each.id === value);

      return [
        {
          ids: tasks.map((task) => task.id),
          changes: { statusId: value },
          shown: status ? { statusType: status.type } : {},
        },
      ];
    }

    return teamIds.flatMap((teamId): BulkJob[] => {
      const status = statuses.get(teamId)?.find((each) => each.type === Number(value));
      const ids = tasks.filter((task) => task.teamId === teamId).map((task) => task.id);

      return status
        ? [{ ids, changes: { statusId: status.id }, shown: { statusType: status.type } }]
        : [];
    });
  };
};

/** The Actions menu's pages: the main list, then one per property. */
const ActionPages = ({
  tasks,
  page,
  setPage,
  done,
  onClear,
}: {
  tasks: Task[];
  page: Page;
  setPage: (page: Page) => void;
  done: () => void;
  onClear: () => void;
}) => {
  const bulk = useBulkUpdate();
  const remove = useBulkRemove(onClear);
  const archive = useBulkArchive(onClear);
  const archived = tasks.every((task) => task.archivedAt);
  const ids = tasks.map((task) => task.id);
  const teamIds = [...new Set(tasks.map((task) => task.teamId))];
  const [onlyTeam] = teamIds.length === 1 ? teamIds : [];
  const statusJobs = useStatusJobs(tasks, teamIds);
  const members = useTeamMemberOptions(teamIds);
  const statuses = useStatusOptions(onlyTeam);
  const statusTypes = useStatusTypeOptions();
  const priorities = usePriorityOptions();
  const projects = useProjectOptions(onlyTeam);

  const apply = (jobs: BulkJob[]) => {
    done();
    void bulk.change(jobs);
  };

  const all = (changes: BulkJob['changes']) => apply([{ ids, changes }]);
  const back = () => setPage('main');

  if (page === 'assignee') {
    return <SubPage {...members} onBack={back} onSelect={(assigneeId) => all({ assigneeId })} />;
  }

  if (page === 'status') {
    return (
      <SubPage
        options={onlyTeam ? statuses : statusTypes}
        onBack={back}
        onSelect={(value) => apply(statusJobs(value))}
      />
    );
  }

  if (page === 'priority') {
    return (
      <SubPage
        options={priorities}
        onBack={back}
        onSelect={(priority) => all({ priority: Number(priority) })}
      />
    );
  }

  if (page === 'project') {
    return (
      <SubPage
        options={projects}
        onBack={back}
        onSelect={(projectId) => all({ projectId, milestoneId: null })}
      />
    );
  }

  return (
    <MainPage
      onlyTeam={onlyTeam}
      setPage={setPage}
      all={all}
      archived={archived}
      onArchive={() => {
        done();
        void archive(ids, archived);
      }}
      onDelete={() => {
        done();
        remove(ids);
      }}
    />
  );
};

/** The Actions menu's first page. */
const MainPage = ({
  onlyTeam,
  setPage,
  all,
  archived,
  onArchive,
  onDelete,
}: {
  onlyTeam: string | undefined;
  setPage: (page: Page) => void;
  all: (changes: BulkJob['changes']) => void;
  /** Every selected task is archived: the item restores them. */
  archived: boolean;
  onArchive: () => void;
  onDelete: () => void;
}) => {
  const { t } = useTranslation('operation');
  const me = useMe();

  return (
    <Command>
      <Command.Input placeholder={t('search', 'Search')} focusOnMount />
      <Command.List>
        {me.can('task.update') && (
          <Command.Group>
            {me.userId && (
              <Command.Item onSelect={() => all({ assigneeId: me.userId })}>
                <IconUserCircle />
                {t('assign-to-me', 'Assign to me')}
              </Command.Item>
            )}
            <Command.Item onSelect={() => setPage('assignee')}>
              <IconUser />
              {t('assign-to', 'Assign to…')}
            </Command.Item>
            <Command.Item onSelect={() => setPage('status')}>
              <IconProgressCheck />
              {t('change-status', 'Change status…')}
            </Command.Item>
            <Command.Item onSelect={() => setPage('priority')}>
              <IconAlertSquareRounded />
              {t('change-priority', 'Change priority…')}
            </Command.Item>
            {onlyTeam && (
              <Command.Item onSelect={() => setPage('project')}>
                <IconClipboard />
                {t('add-to-project', 'Add to project…')}
              </Command.Item>
            )}
            <Command.Item onSelect={onArchive}>
              <IconArchive />
              {archived ? t('restore', 'Restore') : t('archive', 'Archive')}
            </Command.Item>
          </Command.Group>
        )}
        {me.can('task.remove') && (
          <Command.Group>
            <Command.Item variant="destructive" onSelect={onDelete}>
              <IconTrash />
              {t('delete', 'Delete')}
            </Command.Item>
          </Command.Group>
        )}
      </Command.List>
    </Command>
  );
};

/** The selected tasks' count and their Actions, at the bottom of the screen; the table's and the list's. */
export const TasksCommandBar = ({ tasks, onClear }: { tasks: Task[]; onClear: () => void }) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState<Page>('main');

  return (
    <CommandBar open={tasks.length > 0}>
      <CommandBar.Bar>
        <CommandBar.Value onClose={onClear}>
          {t('selected-count', '{{count}} selected', { count: tasks.length })}
        </CommandBar.Value>
        {(me.can('task.update') || me.can('task.remove')) && (
          <>
            <Separator.Inline />
            <Popover
              open={open}
              onOpenChange={(next) => {
                setOpen(next);
                setPage('main');
              }}
            >
              <Popover.Trigger render={<Button variant="secondary" />}>
                <IconRepeat />
                {t('actions', 'Actions')}
              </Popover.Trigger>
              <Popover.Content
                variant="flush"
                className="min-w-70"
                align="end"
                side="top"
                sideOffset={10}
              >
                <ActionPages
                  tasks={tasks}
                  page={page}
                  setPage={setPage}
                  done={() => setOpen(false)}
                  onClear={onClear}
                />
              </Popover.Content>
            </Popover>
          </>
        )}
      </CommandBar.Bar>
    </CommandBar>
  );
};
