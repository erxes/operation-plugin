import { IconChevronRight, IconPlus, IconUsersGroup } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Button, IconComponent, Skeleton } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { EmptyState, ErrorState } from '~/components/States.tsx';
import { paths } from '~/layout/paths.ts';
import { useLive } from '~/lib/live.ts';
import { useMe } from '~/lib/me.ts';
import { orpc } from '~/orpc.ts';
import { SettingsPage } from './SettingsPage.tsx';

/** Settings › Teams: every team, and the way to start one. */
export const TeamsSettingsPage = () => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const teams = useQuery(orpc.teams.list.queryOptions({ input: {} }));
  const mine = useQuery(orpc.teams.list.queryOptions({ input: { mine: true } }));
  const myTeamIds = new Set((mine.data ?? []).map((team) => team.id));

  useLive(['teams'], [orpc.teams.key()]);

  const newTeam = me.can('team.create') && (
    <Button nativeButton={false} render={<Link to={paths.settingsNewTeam} />}>
      <IconPlus />
      {t('new-team', 'New team')}
    </Button>
  );

  return (
    <SettingsPage
      crumbs={[{ label: t('teams', 'Teams'), to: paths.settingsTeams, icon: IconUsersGroup }]}
      actions={newTeam}
    >
      {teams.error ? (
        <ErrorState error={teams.error} retry={() => void teams.refetch()} />
      ) : teams.isPending ? (
        <div className="flex flex-col gap-2" aria-busy>
          {[0, 1, 2].map((index) => (
            <Skeleton key={index} className="h-12" />
          ))}
        </div>
      ) : teams.data.length === 0 ? (
        <EmptyState
          icon={<IconUsersGroup />}
          title={t('no-teams', 'No teams yet')}
          description={t(
            'no-teams-hint',
            'Tasks, cycles and triage belong to a team. Create one for each group that plans work together.',
          )}
          action={newTeam}
        />
      ) : (
        <ul className="divide-y rounded-lg border bg-background">
          {teams.data.map((team) => (
            <li key={team.id}>
              <Link
                to={paths.settingsTeam(team.id)}
                className="flex items-center gap-3 px-4 py-3 text-sm hover:bg-accent/50"
              >
                <IconComponent name={team.icon} className="size-4 shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{team.name}</span>
                  {team.description && (
                    <span className="block truncate text-xs text-muted-foreground">
                      {team.description}
                    </span>
                  )}
                </span>
                {myTeamIds.has(team.id) && (
                  <span className="text-xs text-muted-foreground">{t('member', 'Member')}</span>
                )}
                <IconChevronRight className="size-4 text-muted-foreground" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </SettingsPage>
  );
};
