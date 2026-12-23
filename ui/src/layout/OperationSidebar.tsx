import {
  IconTargetArrow,
  IconAlertTriangle,
  IconCaretLeftRight,
  IconCaretRightFilled,
  IconCircleDot,
  IconChartBar,
  IconClock,
  IconChecklist,
  IconClipboard,
  IconDotsVertical,
  IconInbox,
  IconRestore,
  IconSettings,
  IconTemplate,
  IconUserFilled,
  IconUsers,
  IconUsersGroup,
} from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import {
  Collapsible,
  DropdownMenu,
  IconComponent,
  NavigationMenuLinkItem,
  Sidebar,
  Skeleton,
  stored,
} from 'erxes-ui';
import { useAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { useLive } from '~/lib/live.ts';
import { useInboxUnread } from '@/inbox/useInbox.ts';
import { useMe } from '~/lib/me.ts';
import type { Team } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { paths } from './paths.ts';

/** Teams a member folded or unfolded in "Your teams", kept in this browser. */
const openTeamsState = stored({
  key: 'erxes:operation:open-teams',
  schema: z.record(z.string().max(64), z.boolean()),
  initial: {},
});

/** The team's settings, and each of their sections straight away. */
const TeamActions = ({ team }: { team: Team }) => {
  const { t } = useTranslation('operation');
  const navigate = useNavigate();
  const settings = paths.settingsTeam(team.id);

  const sections = [
    { to: settings, label: t('go-to-team-settings', 'Go to team settings'), icon: IconSettings },
    { to: `${settings}/members`, label: t('members', 'Members'), icon: IconUsers },
    { to: `${settings}/statuses`, label: t('statuses', 'Statuses'), icon: IconCircleDot },
    { to: `${settings}/templates`, label: t('templates', 'Templates'), icon: IconTemplate },
  ];

  return (
    <DropdownMenu>
      <DropdownMenu.Trigger
        render={<Sidebar.MenuAction showOnHover aria-label={t('team-actions', 'Team actions')} />}
      >
        <IconDotsVertical />
      </DropdownMenu.Trigger>
      <DropdownMenu.Content side="right" align="start" className="w-60">
        {sections.map(({ to, label, icon: Icon }) => (
          <DropdownMenu.Item key={to} onClick={() => void navigate(to)}>
            <Icon />
            {label}
          </DropdownMenu.Item>
        ))}
      </DropdownMenu.Content>
    </DropdownMenu>
  );
};

/** A team that unfolds to its pages; the team on screen starts unfolded. */
const TeamItem = ({ team }: { team: Team }) => {
  const { t } = useTranslation('operation');
  const { pathname } = useLocation();
  const [openTeams, setOpenTeams] = useAtom(openTeamsState);
  const taskId = pathname.match(/^\/operation\/tasks\/([^/]+)$/)?.[1];

  // A task's page belongs to its team too.
  const detail = useQuery({
    ...orpc.tasks.get.queryOptions({ input: { id: taskId ?? '' } }),
    enabled: Boolean(taskId),
  });

  const taskInTeam = detail.data?.teamId === team.id;
  const inTeam = pathname.startsWith(`/operation/team/${team.id}/`) || taskInTeam;

  const open = openTeams[team.id] ?? inTeam;

  const items = [
    ...(team.triageEnabled
      ? [{ to: paths.teamTriage(team.id), name: t('triage', 'Triage'), icon: IconCaretLeftRight }]
      : []),
    { to: paths.teamProjects(team.id), name: t('projects', 'Projects'), icon: IconClipboard },
    {
      to: paths.teamTasks(team.id),
      name: t('tasks', 'Tasks'),
      icon: IconChecklist,
      isActive: taskInTeam,
    },
    ...(team.cycleEnabled
      ? [{ to: paths.teamCycles(team.id), name: t('cycles', 'Cycles'), icon: IconRestore }]
      : []),
  ];

  // The team is the list's item and its pages a list inside it, so the sidebar stays one list.
  return (
    <Collapsible
      className="group/team"
      open={open}
      onOpenChange={(next) => setOpenTeams({ ...openTeams, [team.id]: next })}
      render={<Sidebar.MenuItem />}
    >
      <Collapsible.Trigger render={<Sidebar.MenuButton />}>
        <IconComponent name={team.icon} />
        <span className="min-w-0 truncate font-semibold">{team.name}</span>
        <IconCaretRightFilled className="size-3 shrink-0 text-accent-foreground transition-transform group-data-open/team:rotate-90" />
      </Collapsible.Trigger>
      <TeamActions team={team} />
      <Collapsible.Panel>
        <Sidebar.Menu className="mt-1">
          {items.map((item) => (
            <NavigationMenuLinkItem key={item.to} itemClassName="ml-4" {...item} />
          ))}
        </Sidebar.Menu>
      </Collapsible.Panel>
    </Collapsible>
  );
};

/** "Your teams", folding away: each team the member is in, or how to get one. */
const TeamsNavigation = () => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const teams = useQuery(orpc.teams.list.queryOptions({ input: { mine: true } }));

  useLive(['teams'], [orpc.teams.key()]);

  return (
    <Collapsible defaultOpen className="group">
      <Sidebar.Group>
        <Collapsible.Trigger
          nativeButton={false}
          render={<Sidebar.GroupLabel className="cursor-pointer" />}
        >
          <Collapsible.TriggerIcon />
          {t('your-teams', 'Your teams')}
        </Collapsible.Trigger>
        <Collapsible.Panel>
          <Sidebar.GroupContent className="mt-1">
            <Sidebar.Menu>
              {teams.isPending &&
                [0, 1, 2].map((index) => (
                  <Sidebar.MenuItem key={index}>
                    <Skeleton className="my-1 h-4" />
                  </Sidebar.MenuItem>
                ))}
              {teams.error && (
                <Sidebar.MenuItem>
                  <p className="flex items-center gap-2 px-2 py-1 text-xs text-destructive">
                    <IconAlertTriangle className="size-4" />
                    {t('teams-failed', 'Teams did not load')}
                  </p>
                </Sidebar.MenuItem>
              )}
              {teams.data?.length === 0 && !me.can('team.create') && (
                <Sidebar.MenuItem>
                  <p className="px-2 py-1 text-xs text-muted-foreground">
                    {t('no-teams', 'You are not in a team yet. Ask an admin to add you.')}
                  </p>
                </Sidebar.MenuItem>
              )}
              {teams.data?.length === 0 && me.can('team.create') && (
                <Sidebar.MenuItem>
                  <Sidebar.MenuButton render={<Link to={paths.settingsTeams} />}>
                    <IconUsersGroup />
                    <span>{t('create-first-team', 'Create a team')}</span>
                  </Sidebar.MenuButton>
                </Sidebar.MenuItem>
              )}
              {teams.data?.map((team) => (
                <TeamItem key={team.id} team={team} />
              ))}
            </Sidebar.Menu>
          </Sidebar.GroupContent>
        </Collapsible.Panel>
      </Sidebar.Group>
    </Collapsible>
  );
};

/** Inbox, with its unread count, as Linear's sidebar starts. */
const InboxItem = () => {
  const { t } = useTranslation('operation');
  const { pathname } = useLocation();
  const unread = useInboxUnread();

  return (
    <Sidebar.MenuItem>
      <Sidebar.MenuButton isActive={pathname === paths.inbox} render={<Link to={paths.inbox} />}>
        <IconInbox />
        <span className="min-w-0 flex-1 truncate">{t('inbox', 'Inbox')}</span>
      </Sidebar.MenuButton>
      {unread > 0 && <Sidebar.MenuBadge>{unread > 99 ? '99+' : unread}</Sidebar.MenuBadge>}
    </Sidebar.MenuItem>
  );
};

/** Inbox and the member's own tasks, then projects, initiatives, timesheet and insights, then their teams. */
export const OperationSidebar = () => {
  const { t } = useTranslation('operation');
  const { pathname } = useLocation();

  return (
    <>
      <Sidebar.Group variant="flush">
        <Sidebar.GroupContent>
          <Sidebar.Menu>
            <InboxItem />
            {/* Only the list itself: a task's page belongs to its team's Tasks. */}
            <Sidebar.MenuItem>
              <Sidebar.MenuButton
                isActive={pathname === paths.myTasks}
                render={<Link to={paths.myTasks} />}
              >
                <IconUserFilled className="text-accent-foreground" />
                <span className="min-w-0 flex-1 truncate">{t('my-tasks', 'My tasks')}</span>
              </Sidebar.MenuButton>
            </Sidebar.MenuItem>
            <NavigationMenuLinkItem
              to={paths.projects}
              name={t('projects', 'Projects')}
              icon={IconClipboard}
            />
            <NavigationMenuLinkItem
              to={paths.initiatives}
              name={t('initiatives', 'Initiatives')}
              icon={IconTargetArrow}
            />
            <NavigationMenuLinkItem
              to={paths.timesheet}
              name={t('timesheet', 'Timesheet')}
              icon={IconClock}
            />
            <NavigationMenuLinkItem
              to={paths.insights}
              name={t('insights', 'Insights')}
              icon={IconChartBar}
            />
          </Sidebar.Menu>
        </Sidebar.GroupContent>
      </Sidebar.Group>
      <Sidebar.Separator />
      <TeamsNavigation />
    </>
  );
};
