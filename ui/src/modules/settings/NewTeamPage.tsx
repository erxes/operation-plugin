import { IconUsersGroup } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Form } from 'erxes-ui';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Navigate, useNavigate } from 'react-router-dom';
import { paths } from '~/layout/paths.ts';
import { useMe } from '~/lib/me.ts';
import { STATUS_TYPE_LABELS } from '~/lib/types.ts';
import { useMutationHandlers } from '~/lib/mutations.ts';
import { orpc } from '~/orpc.ts';
import { SettingsPage } from './SettingsPage.tsx';
import { TeamDetailsSection, TeamWorkflowSection } from './TeamFields.tsx';
import { newTeamValues, teamInputOf, type TeamValues } from './teamValues.ts';

/** Settings › Teams › New team; Create opens the new team's settings. */
export const NewTeamPage = () => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const navigate = useNavigate();
  const form = useForm<TeamValues>({ defaultValues: newTeamValues });

  const create = useMutation(
    orpc.teams.create.mutationOptions(useMutationHandlers([orpc.teams.key()])),
  );

  // The team's first statuses, named in the member's language.
  const statusNames = Object.entries(STATUS_TYPE_LABELS).map(([type, [key, english]]) => ({
    type: Number(type),
    name: t(key, english),
  }));

  const submit = form.handleSubmit((values) =>
    create.mutate(
      { ...teamInputOf(values), statusNames },
      {
        onSuccess: (team) => void navigate(paths.settingsTeam(team.id), { replace: true }),
      },
    ),
  );

  if (me.loaded && !me.can('team.create')) return <Navigate to={paths.settingsTeams} replace />;

  return (
    <SettingsPage
      crumbs={[
        { label: t('teams', 'Teams'), to: paths.settingsTeams, icon: IconUsersGroup },
        { label: t('new-team', 'New team'), to: paths.settingsNewTeam },
      ]}
    >
      <p className="text-sm text-muted-foreground">
        {t(
          'new-team-hint',
          'You join it as its first member. It starts with Backlog, Todo, In progress, Done and Cancelled.',
        )}
      </p>
      <Form {...form}>
        <form className="flex flex-col gap-4" noValidate onSubmit={(event) => void submit(event)}>
          <TeamDetailsSection />
          <TeamWorkflowSection />
          <Form.SaveBar saving={create.isPending} saveLabel={t('create-team', 'Create team')} />
        </form>
      </Form>
    </SettingsPage>
  );
};
