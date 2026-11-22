import { IconUsersGroup } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { buttonVariants, Skeleton } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router-dom';
import { ErrorState } from '~/components/States.tsx';
import { teamIcon } from '~/components/teamIcon.tsx';
import { paths } from '~/layout/paths.ts';
import { useLive } from '~/lib/live.ts';
import { orpc } from '~/orpc.ts';
import { SettingsPage } from './SettingsPage.tsx';
import { StatusesSection } from './StatusesSection.tsx';
import { TeamGeneralSection } from './TeamGeneralSection.tsx';
import { TeamMembersSection } from './TeamMembersSection.tsx';
import { TemplatesSection } from './TemplatesSection.tsx';

const TABS = ['general', 'members', 'statuses', 'templates'] as const;

type Tab = (typeof TABS)[number];

/** Settings › Teams › a team: its settings, members, statuses and templates, one route each. */
export const TeamSettingsPage = () => {
  const { t } = useTranslation('operation');
  const { teamId = '', tab: tabParam } = useParams();
  const tab: Tab = TABS.find((candidate) => candidate === tabParam) ?? 'general';
  const team = useQuery(orpc.teams.get.queryOptions({ input: { id: teamId } }));

  const labels: Record<Tab, string> = {
    general: t('general', 'General'),
    members: t('members', 'Members'),
    statuses: t('statuses', 'Statuses'),
    templates: t('templates', 'Templates'),
  };

  useLive(['teams', `statuses.${teamId}`], [orpc.teams.key(), orpc.statuses.key()]);

  return (
    <SettingsPage
      crumbs={[
        { label: t('teams', 'Teams'), to: paths.settingsTeams, icon: IconUsersGroup },
        ...(team.data
          ? [
              {
                label: team.data.name,
                to: paths.settingsTeam(teamId),
                icon: teamIcon(team.data.icon),
              },
            ]
          : []),
      ]}
    >
      {team.error ? (
        <ErrorState error={team.error} retry={() => void team.refetch()} />
      ) : !team.data ? (
        <div className="flex flex-col gap-4" aria-busy>
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : (
        <>
          <nav
            aria-label={t('team-sections', 'Team sections')}
            className="flex flex-wrap gap-1 border-b pb-2"
          >
            {TABS.map((section) => (
              <Link
                key={section}
                to={`${paths.settingsTeam(teamId)}/${section}`}
                aria-current={tab === section ? 'page' : undefined}
                className={buttonVariants({
                  size: 'sm',
                  variant: tab === section ? 'secondary' : 'ghost',
                })}
              >
                {labels[section]}
              </Link>
            ))}
          </nav>
          {tab === 'general' && (
            // A newer team (saved here or elsewhere) starts the form again from it.
            <TeamGeneralSection key={team.data.updatedAt.toString()} team={team.data} />
          )}
          {tab === 'members' && <TeamMembersSection team={team.data} />}
          {tab === 'statuses' && <StatusesSection teamId={teamId} />}
          {tab === 'templates' && <TemplatesSection team={team.data} />}
        </>
      )}
    </SettingsPage>
  );
};
