import {
  IconAlertSquareRounded,
  IconCalendarDue,
  IconRefresh,
  IconTag,
  IconTagOff,
  IconTriangleSquareCircle,
  IconClipboard,
  IconProgressCheck,
  IconRepeat,
  IconTrash,
  IconArchive,
  IconUser,
  IconUserCircle,
  type Icon,
} from '@tabler/icons-react';
import { Button, Command, CommandBar, Popover, Separator } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMe } from '~/lib/me.ts';
import type { Task } from '~/lib/types.ts';
import { useBulkArchive } from './useBulkArchive.ts';
import { useBulkRemove } from './useBulkRemove.ts';
import { useBulkUpdate } from './useTaskChanges.ts';
import { PROPERTY_PAGES, type PropertyPage, SubPage, usePropertyPages } from './TaskBulkPages.tsx';

type Page = 'main' | PropertyPage;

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
  const me = useMe();
  const bulk = useBulkUpdate();
  const remove = useBulkRemove(onClear);
  const archive = useBulkArchive(onClear);
  const archived = tasks.every((task) => task.archivedAt);
  const ids = tasks.map((task) => task.id);

  const pages = usePropertyPages(tasks, (jobs) => {
    done();
    void bulk.change(jobs);
  });

  if (page !== 'main') return <SubPage {...pages[page]} onBack={() => setPage('main')} />;

  // Pages that need one team, or choices the team has, show only then.
  const shown = PROPERTY_PAGES.filter((each) =>
    ['project', 'cycle'].includes(each)
      ? Boolean(pages.onlyTeam)
      : pages[each].options.length > 0 || each === 'assignee',
  );

  return (
    <MainPage
      pages={shown}
      setPage={setPage}
      assignToMe={me.userId ? () => pages.assignee.onSelect(me.userId ?? '') : undefined}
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

/** Each property page's item on the first page. */
const usePageItems = (): Record<PropertyPage, [icon: Icon, label: string]> => {
  const { t } = useTranslation('operation');

  return {
    assignee: [IconUser, t('assign-to', 'Assign to…')],
    status: [IconProgressCheck, t('change-status', 'Change status…')],
    priority: [IconAlertSquareRounded, t('change-priority', 'Change priority…')],
    project: [IconClipboard, t('add-to-project', 'Add to project…')],
    cycle: [IconRefresh, t('move-to-cycle', 'Move to cycle…')],
    addTag: [IconTag, t('add-tag', 'Add tag…')],
    removeTag: [IconTagOff, t('remove-tag', 'Remove tag…')],
    estimate: [IconTriangleSquareCircle, t('set-estimate', 'Set estimate…')],
    due: [IconCalendarDue, t('set-due-date', 'Set due date…')],
  };
};

/** The Actions menu's first page. */
const MainPage = ({
  pages,
  setPage,
  assignToMe,
  archived,
  onArchive,
  onDelete,
}: {
  pages: PropertyPage[];
  setPage: (page: Page) => void;
  assignToMe?: () => void;
  /** Every selected task is archived: the item restores them. */
  archived: boolean;
  onArchive: () => void;
  onDelete: () => void;
}) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const items = usePageItems();

  return (
    <Command>
      <Command.Input placeholder={t('search', 'Search')} focusOnMount />
      <Command.List>
        {me.can('task.update') && (
          <Command.Group>
            {assignToMe && (
              <Command.Item onSelect={assignToMe}>
                <IconUserCircle />
                {t('assign-to-me', 'Assign to me')}
              </Command.Item>
            )}
            {pages.map((page) => {
              const [Icon, label] = items[page];

              return (
                <Command.Item key={page} onSelect={() => setPage(page)}>
                  <Icon />
                  {label}
                </Command.Item>
              );
            })}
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
