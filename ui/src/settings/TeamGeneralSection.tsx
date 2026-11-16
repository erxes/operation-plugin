import { IconTrash } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Button, Form, toast, useConfirm } from 'erxes-ui';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { paths } from '../layout/paths.ts';
import { useMe } from '../lib/me.ts';
import { useMutationHandlers } from '../lib/mutations.ts';
import { ESTIMATE_TYPES, type Team } from '../lib/types.ts';
import { orpc } from '../orpc.ts';
import { TeamDetailsSection, TeamWorkflowSection } from './TeamFields.tsx';
import { teamInputOf, teamValuesOf, type TeamValues } from './teamValues.ts';

/** The team's own settings in one form; Save sends what the cards hold. */
const TeamForm = ({ team, canEdit }: { team: Team; canEdit: boolean }) => {
  const { t } = useTranslation('operation');
  const { confirm } = useConfirm();
  const form = useForm<TeamValues>({ defaultValues: teamValuesOf(team) });

  const update = useMutation(
    orpc.teams.update.mutationOptions(useMutationHandlers([orpc.teams.key()])),
  );

  const save = (values: TeamValues) =>
    update.mutate(
      { id: team.id, ...teamInputOf(values) },
      {
        onSuccess: (saved) => {
          form.reset(teamValuesOf(saved));
          toast({ variant: 'success', title: t('team-saved', 'Team settings saved') });
        },
      },
    );

  const submit = form.handleSubmit((values) => {
    const estimatesOff =
      values.estimateType === ESTIMATE_TYPES.notInUse &&
      team.estimateType !== ESTIMATE_TYPES.notInUse;

    if (!estimatesOff) {
      save(values);

      return;
    }

    void confirm({
      message: t(
        'estimates-off-confirm',
        'Turn estimates off? The estimates on this team’s tasks are cleared.',
      ),
    }).then(() => save(values));
  });

  return (
    <Form {...form}>
      <form className="flex flex-col gap-4" noValidate onSubmit={(event) => void submit(event)}>
        <TeamDetailsSection disabled={!canEdit} />
        <TeamWorkflowSection disabled={!canEdit} />
        {canEdit && <Form.SaveBar saving={update.isPending} />}
      </form>
    </Form>
  );
};

const DeleteTeamSection = ({ team }: { team: Team }) => {
  const { t } = useTranslation('operation');
  const navigate = useNavigate();
  const { confirm } = useConfirm();

  const remove = useMutation(
    orpc.teams.remove.mutationOptions(
      useMutationHandlers(
        [orpc.teams.key(), orpc.tasks.key(), orpc.projects.key()],
        () => void navigate(paths.settingsTeams),
      ),
    ),
  );

  return (
    <Form.Section
      variant="destructive"
      title={t('delete-team', 'Delete team')}
      description={t(
        'delete-team-hint',
        'Deletes its tasks, cycles, triage and templates, and projects of this team only. Projects shared with other teams stay with them.',
      )}
    >
      <Button
        variant="destructive"
        disabled={remove.isPending}
        onClick={() =>
          void confirm({
            message: t(
              'delete-team-confirm',
              'Delete {{name}} and all its work? This cannot be undone.',
              { name: team.name },
            ),
          }).then(() => remove.mutate({ id: team.id }))
        }
      >
        <IconTrash />
        {t('delete-team', 'Delete team')}
      </Button>
    </Form.Section>
  );
};

/** The team's General tab. */
export const TeamGeneralSection = ({ team }: { team: Team }) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const canEdit = me.can('team.update');

  return (
    <>
      {me.loaded && !canEdit && (
        <p className="rounded-md border bg-muted px-3 py-2 text-sm text-muted-foreground">
          {t('team-read-only', 'Only members who may update teams can change these settings.')}
        </p>
      )}
      <TeamForm team={team} canEdit={canEdit} />
      {me.can('team.remove') && <DeleteTeamSection team={team} />}
    </>
  );
};
