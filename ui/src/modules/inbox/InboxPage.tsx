import { IconChecks, IconInbox, IconSettings } from '@tabler/icons-react';
import {
  AppBreadcrumb,
  Button,
  buttonVariants,
  PageContainer,
  PageHeader,
  Skeleton,
  Tabs,
  Tooltip,
  useCurrentRecord,
  useOpenRecord,
} from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import { ScrollMore } from '~/components/ScrollMore.tsx';
import { EmptyState } from '~/components/States.tsx';
import { paths } from '~/layout/paths.ts';
import { chunks } from '~/lib/chunks.ts';
import { useMembers } from '~/lib/members.ts';
import { PLUGIN } from '~/orpc.ts';
import { PROJECT_TYPE } from '@/projects/record/projectRecord.ts';
import { TASK_TYPE } from '@/tasks/record/taskRecord.ts';
import { useTeamStatuses, useTeamsById } from '@/tasks/useTasks.ts';
import { InboxRow } from './InboxRow.tsx';
import {
  type InboxRow as Row,
  MENTION,
  useInbox,
  useInboxActions,
  useInboxTasks,
  useInboxUnread,
} from './useInbox.ts';

/** Core's panel type for the record a row is about, when it has one. */
const PANELS: Record<string, string> = {
  [`${PLUGIN}.task`]: TASK_TYPE,
  [`${PLUGIN}.project`]: PROJECT_TYPE,
};

/** All or only unread, with the unread count. */
const InboxTabs = ({
  unreadOnly,
  onChange,
  unread,
}: {
  unreadOnly: boolean;
  onChange: (unreadOnly: boolean) => void;
  unread: number;
}) => {
  const { t } = useTranslation('operation');

  return (
    <div className="flex border-b px-3">
      <Tabs
        value={unreadOnly ? 'unread' : 'all'}
        onValueChange={(next) => onChange(next === 'unread')}
      >
        <Tabs.List variant="flush" className="min-h-9">
          <Tabs.Trigger value="all">{t('all', 'All')}</Tabs.Trigger>
          <Tabs.Trigger value="unread">
            {t('unread', 'Unread')}
            {unread > 0 && <span className="ml-1 text-xs text-muted-foreground">{unread}</span>}
          </Tabs.Trigger>
        </Tabs.List>
      </Tabs>
    </div>
  );
};

/** The rows, newest first; scrolling loads more. */
const InboxList = ({ unreadOnly }: { unreadOnly: boolean }) => {
  const { t } = useTranslation('operation');
  const navigate = useNavigate();
  const { open } = useOpenRecord();
  const shown = useCurrentRecord();
  const inbox = useInbox({ unread: unreadOnly });
  const actions = useInboxActions();
  const tasks = useInboxTasks(inbox.rows);
  const teams = useTeamsById();
  const statuses = useTeamStatuses([...tasks.values()].map((task) => task.teamId));
  const actors = useMembers(inbox.rows.map(({ latest }) => latest.actorId));

  const openRow = (row: Row) => {
    const { entityType, entityId, link } = row.latest;
    const panel = entityType ? PANELS[entityType] : undefined;

    if (row.unreadIds.length) actions.markRead.mutate({ ids: row.unreadIds });

    if (panel && entityId) open({ contentType: panel, contentId: entityId });
    else if (link) void navigate(link);
  };

  const markRow = (row: Row, read: boolean) =>
    actions.markRead.mutate({
      ids: read ? row.unreadIds : row.notifications.slice(0, 1).map(({ id }) => id),
      read,
    });

  if (!inbox.pending && !inbox.more.error && inbox.rows.length === 0) {
    return (
      <EmptyState
        icon={<IconInbox />}
        title={
          unreadOnly
            ? t('inbox-no-unread', 'No unread notifications')
            : t('inbox-empty', 'Inbox is empty')
        }
        description={t(
          'inbox-empty-hint',
          'Assignments, mentions and changes to tasks you subscribe to land here.',
        )}
      />
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto hide-scroll">
      <Tooltip.Provider>
        <ul>
          {inbox.rows.map((row) => {
            const task = tasks.get(row.latest.entityId ?? '');

            return (
              <InboxRow
                key={row.key}
                row={row}
                task={task}
                team={task && teams.get(task.teamId)}
                status={task && statuses.get(task.teamId)?.find(({ id }) => id === task.statusId)}
                actor={actors.get(row.latest.actorId ?? '')}
                picked={Boolean(shown && shown.contentId === row.latest.entityId)}
                onOpen={openRow}
                onRead={markRow}
                onDelete={(next) => actions.remove.mutate(next.notifications.map(({ id }) => id))}
                onUnsubscribe={(next) => actions.unsubscribe.mutate({ id: next.id })}
              />
            );
          })}
        </ul>
      </Tooltip.Provider>
      {inbox.pending && inbox.rows.length === 0 ? (
        <div aria-busy className="flex flex-col gap-1 p-2">
          {[0, 1, 2, 3].map((key) => (
            <Skeleton key={key} className="h-12" />
          ))}
        </div>
      ) : (
        <ScrollMore query={inbox.more} pending={false} />
      )}
    </div>
  );
};

/** Marks Operation's notifications read, and its mentions loaded so far. */
const MarkAllRead = ({ unread }: { unread: number }) => {
  const { t } = useTranslation('operation');
  const { markRead } = useInboxActions();
  const { rows } = useInbox({ unread: true });

  const mentions = rows.flatMap(({ notifications }) =>
    notifications.filter((item) => item.kind === MENTION && !item.readAt).map(({ id }) => id),
  );

  const markAll = () => {
    markRead.mutate({ source: PLUGIN });

    for (const ids of chunks(mentions, 200)) markRead.mutate({ ids });
  };

  return (
    <Button variant="outline" disabled={!unread || markRead.isPending} onClick={markAll}>
      <IconChecks />
      {t('mark-all-read', 'Mark all read')}
    </Button>
  );
};

/**
 * `/operation/inbox`, as Linear's: one row per task (or other record) with what last happened
 * to it. Opening a row shows the record in core's panel and marks it read.
 */
export const InboxPage = () => {
  const { t } = useTranslation('operation');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const unread = useInboxUnread();

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb
            items={[{ label: t('inbox', 'Inbox'), to: paths.inbox, icon: IconInbox }]}
          />
        </PageHeader.Start>
        <PageHeader.End>
          <Link to="/settings/notifications" className={buttonVariants({ variant: 'ghost' })}>
            <IconSettings />
            {t('notification-settings', 'Notification settings')}
          </Link>
          <MarkAllRead unread={unread} />
        </PageHeader.End>
      </PageHeader>
      <InboxTabs unreadOnly={unreadOnly} onChange={setUnreadOnly} unread={unread} />
      <InboxList key={String(unreadOnly)} unreadOnly={unreadOnly} />
    </PageContainer>
  );
};
