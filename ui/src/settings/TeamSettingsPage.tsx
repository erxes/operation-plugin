import { IconUsersGroup } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Breadcrumb, buttonVariants, PageContainer, PageHeader, Skeleton } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router-dom';
import { ErrorState } from '../components/States.tsx';
import { paths } from '../layout/paths.ts';
import { useLive } from '../lib/live.ts';
import { orpc } from '../orpc.ts';
import { StatusesSection } from './StatusesSection.tsx';
import { TeamGeneralSection } from './TeamGeneralSection.tsx';
import { TeamMembersSection } from './TeamMembersSection.tsx';
import { TemplatesSection } from './TemplatesSection.tsx';

const TABS = ['general', 'members', 'statuses', 'templates'] as const;

type Tab = (typeof TABS)[number];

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
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <Breadcrumb>
            <Breadcrumb.List>
              <Breadcrumb.Item>
                <Link to={paths.settingsTeams} className={buttonVariants({ variant: 'ghost' })}>
                  <IconUsersGroup />
                  {t('teams', 'Teams')}
                </Link>
              </Breadcrumb.Item>
              <Breadcrumb.Separator />
              <Breadcrumb.Page className="max-w-64">
                <span className="truncate">{team.data?.name}</span>
              </Breadcrumb.Page>
            </Breadcrumb.List>
          </Breadcrumb>
        </PageHeader.Start>
      </PageHeader>
      {team.error ? (
        <ErrorState error={team.error} retry={() => void team.refetch()} />
      ) : !team.data ? (
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-4" aria-busy>
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto hide-scroll">
          <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-4">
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
              <TeamGeneralSection key={team.data.updatedAt.toString()} team={team.data} />
            )}
            {tab === 'members' && <TeamMembersSection team={team.data} />}
            {tab === 'statuses' && <StatusesSection teamId={teamId} />}
            {tab === 'templates' && <TemplatesSection team={team.data} />}
          </div>
        </div>
      )}
    </PageContainer>
  );
};
