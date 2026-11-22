import { IconUsersGroup } from '@tabler/icons-react';
import { skipToken, useQuery } from '@tanstack/react-query';
import { Skeleton } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';
import { ErrorState } from '~/components/States.tsx';
import { teamIcon } from '~/components/teamIcon.tsx';
import { paths } from '~/layout/paths.ts';
import { useMe } from '~/lib/me.ts';
import { orpc } from '~/orpc.ts';
import { SettingsPage } from './SettingsPage.tsx';
import { TemplateForm } from './TemplateForm.tsx';

/** Settings › Teams › a team › Templates › a template, or a new one at `templates/new`. */
export const TemplatePage = () => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const { teamId = '', templateId = 'new' } = useParams();
  const isNew = templateId === 'new';
  const team = useQuery(orpc.teams.get.queryOptions({ input: { id: teamId } }));

  const template = useQuery(
    orpc.templates.get.queryOptions({ input: isNew ? skipToken : { id: templateId } }),
  );

  const error = team.error ?? template.error;
  const title = isNew ? t('new-template', 'New template') : (template.data?.name ?? '…');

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
        { label: t('templates', 'Templates'), to: paths.settingsTemplates(teamId) },
        { label: title, to: paths.settingsTemplate(teamId, templateId) },
      ]}
    >
      {error ? (
        <ErrorState
          error={error}
          retry={() => {
            void team.refetch();
            void template.refetch();
          }}
        />
      ) : !team.data || (!isNew && !template.data) ? (
        <div className="flex flex-col gap-4" aria-busy>
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : (
        <TemplateForm
          key={template.data?.id ?? 'new'}
          team={team.data}
          template={template.data ?? null}
          canEdit={me.can(isNew ? 'task.create' : 'task.update')}
        />
      )}
    </SettingsPage>
  );
};
