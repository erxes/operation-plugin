import {
  IconAlertTriangle,
  IconBriefcase,
  IconChecklist,
  IconChevronDown,
  IconInbox,
  IconRefresh,
  IconSquareCheck,
  IconUsersGroup,
} from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { cn, IconComponent, NavigationMenuLinkItem, Sidebar, Skeleton } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router-dom';
import { useLive } from '../lib/live.ts';
import { useMe } from '../lib/me.ts';
import type { Team } from '../lib/types.ts';
import { orpc } from '../orpc.ts';
import { paths } from './paths.ts';

const TeamGroup = ({ team }: { team: Team }) => {
  const { t } = useTranslation('operation');
  const { pathname } = useLocation();
  const base = `/operation/team/${team.id}`;
  const taskId = pathname.match(/^\/operation\/tasks\/([^/]+)$/)?.[1];

  const detail = useQuery({
    ...orpc.tasks.get.queryOptions({ input: { id: taskId ?? '' } }),
    enabled: Boolean(taskId),
  });

  const taskInTeam = detail.data?.teamId === team.id;
  const inTeam = pathname.startsWith(`${base}/`) || taskInTeam;
  const [open, setOpen] = useState(true);

  const items = [
    { to: paths.teamTasks(team.id), label: t('tasks', 'Tasks'), icon: IconChecklist },
    ...(team.triageEnabled
      ? [{ to: paths.teamTriage(team.id), label: t('triage', 'Triage'), icon: IconInbox }]
      : []),
    ...(team.cycleEnabled
      ? [{ to: paths.teamCycles(team.id), label: t('cycles', 'Cycles'), icon: IconRefresh }]
      : []),
    { to: paths.teamProjects(team.id), label: t('projects', 'Projects'), icon: IconBriefcase },
  ];

  return (
    <Sidebar.MenuItem>
      <Sidebar.MenuButton
        isActive={inTeam && !open}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <IconComponent name={team.icon} />
        <span className="min-w-0 flex-1 truncate">{team.name}</span>
        <IconChevronDown
          className={cn('size-4 text-muted-foreground transition-transform', !open && '-rotate-90')}
        />
      </Sidebar.MenuButton>
      {open && (
        <Sidebar.Sub>
          {items.map(({ to, label, icon: Icon }) => (
            <Sidebar.SubItem key={to}>
              <Sidebar.SubButton
                isActive={
                  pathname.startsWith(to) || (taskInTeam && to === paths.teamTasks(team.id))
                }
                render={<Link to={to} />}
              >
                <Icon />
                <span>{label}</span>
              </Sidebar.SubButton>
            </Sidebar.SubItem>
          ))}
        </Sidebar.Sub>
      )}
    </Sidebar.MenuItem>
  );
};

/** My tasks and all projects, then the teams the member is in. */
export const OperationSidebar = () => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const teams = useQuery(orpc.teams.list.queryOptions({ input: { mine: true } }));
  const { pathname } = useLocation();

  useLive(['teams'], [orpc.teams.key()]);

  return (
    <>
      <Sidebar.Group>
        <Sidebar.GroupContent>
          <Sidebar.Menu>
            <Sidebar.MenuItem>
              <Sidebar.MenuButton
                isActive={pathname === paths.myTasks}
                render={<Link to={paths.myTasks} />}
              >
                <IconSquareCheck />
                <span>{t('my-tasks', 'My tasks')}</span>
              </Sidebar.MenuButton>
            </Sidebar.MenuItem>
            <NavigationMenuLinkItem
              pathPrefix="operation"
              path="projects"
              name={t('projects', 'Projects')}
              icon={IconBriefcase}
            />
          </Sidebar.Menu>
        </Sidebar.GroupContent>
      </Sidebar.Group>
      <Sidebar.Group>
        <Sidebar.GroupLabel>{t('your-teams', 'Your teams')}</Sidebar.GroupLabel>
        <Sidebar.GroupContent>
          <Sidebar.Menu>
            {teams.isPending &&
              [0, 1].map((index) => <Skeleton key={index} className="my-1 h-6" />)}
            {teams.error && (
              <p className="flex items-center gap-2 px-2 py-1 text-xs text-destructive">
                <IconAlertTriangle className="size-4" />
                {t('teams-failed', 'Teams did not load')}
              </p>
            )}
            {teams.data?.length === 0 && !me.can('team.create') && (
              <p className="px-2 py-1 text-xs text-muted-foreground">
                {t('no-teams', 'You are not in a team yet. Ask an admin to add you.')}
              </p>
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
              <TeamGroup key={team.id} team={team} />
            ))}
          </Sidebar.Menu>
        </Sidebar.GroupContent>
      </Sidebar.Group>
    </>
  );
};
