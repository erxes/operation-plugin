import { IconChevronRight, IconPlus, IconUsersGroup } from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  Button,
  Dialog,
  IconComponent,
  IconPicker,
  Input,
  Label,
  PageContainer,
  PageHeader,
  Skeleton,
  Textarea,
} from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import { PageTitle } from '../components/PageTitle.tsx';
import { EmptyState, ErrorState } from '../components/States.tsx';
import { paths } from '../layout/paths.ts';
import { useLive } from '../lib/live.ts';
import { useMe } from '../lib/me.ts';
import { useMutationHandlers } from '../lib/mutations.ts';
import { orpc } from '../orpc.ts';

/** Icon, name and description of a new team. */
const TeamFields = ({
  name,
  description,
  icon,
  onNameChange,
  onDescriptionChange,
  onIconChange,
}: {
  name: string;
  description: string;
  icon: string;
  onNameChange: (name: string) => void;
  onDescriptionChange: (description: string) => void;
  onIconChange: (icon: string) => void;
}) => {
  const { t } = useTranslation('operation');

  return (
    <>
      <div className="flex items-end gap-2">
        <div className="shrink-0">
          <IconPicker
            aria-label={t('icon', 'Icon')}
            value={icon}
            onValueChange={(next) => next && onIconChange(next)}
          />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <Label htmlFor="team-name">{t('name', 'Name')}</Label>
          <Input
            id="team-name"
            required
            maxLength={100}
            value={name}
            onChange={(event) => onNameChange(event.target.value)}
          />
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="team-description">{t('description', 'Description')}</Label>
        <Textarea
          id="team-description"
          rows={3}
          value={description}
          onChange={(event) => onDescriptionChange(event.target.value)}
        />
      </div>
    </>
  );
};

const CreateTeamDialog = ({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) => {
  const { t } = useTranslation('operation');
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [icon, setIcon] = useState('IconUsersGroup');

  const create = useMutation(
    orpc.teams.create.mutationOptions(useMutationHandlers([orpc.teams.key()])),
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <Dialog.Content className="max-w-md">
        <Dialog.Header>
          <Dialog.Title>{t('new-team', 'New team')}</Dialog.Title>
          <Dialog.Description>
            {t(
              'new-team-hint',
              'You join it as its first member. It starts with Backlog, Todo, In progress, Done and Cancelled.',
            )}
          </Dialog.Description>
        </Dialog.Header>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();

            if (!name.trim()) return;
            create.mutate(
              { name: name.trim(), description: description.trim(), icon },
              {
                onSuccess: (team) => {
                  onOpenChange(false);
                  void navigate(paths.settingsTeam(team.id));
                },
              },
            );
          }}
        >
          <TeamFields
            name={name}
            description={description}
            icon={icon}
            onNameChange={setName}
            onDescriptionChange={setDescription}
            onIconChange={setIcon}
          />
          <Dialog.Footer>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              {t('cancel', 'Cancel')}
            </Button>
            <Button type="submit" disabled={!name.trim() || create.isPending}>
              {t('create-team', 'Create team')}
            </Button>
          </Dialog.Footer>
        </form>
      </Dialog.Content>
    </Dialog>
  );
};

export const TeamsSettingsPage = () => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const [creating, setCreating] = useState(false);
  const teams = useQuery(orpc.teams.list.queryOptions({ input: {} }));
  const mine = useQuery(orpc.teams.list.queryOptions({ input: { mine: true } }));
  const myTeamIds = new Set((mine.data ?? []).map((team) => team.id));

  useLive(['teams'], [orpc.teams.key()]);

  const newTeam = me.can('team.create') && (
    <Button onClick={() => setCreating(true)}>
      <IconPlus />
      {t('new-team', 'New team')}
    </Button>
  );

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <PageTitle
            items={[{ label: t('teams', 'Teams'), to: paths.settingsTeams, icon: IconUsersGroup }]}
          />
        </PageHeader.Start>
        <PageHeader.End>{newTeam}</PageHeader.End>
      </PageHeader>
      {teams.error ? (
        <ErrorState error={teams.error} retry={() => void teams.refetch()} />
      ) : teams.isPending ? (
        <div className="flex flex-col gap-2 p-4">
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
        <div className="mx-auto w-full max-w-3xl p-4">
          <ul className="divide-y rounded-lg border">
            {teams.data.map((team) => (
              <li key={team.id}>
                <Link
                  to={paths.settingsTeam(team.id)}
                  className="flex items-center gap-3 px-4 py-3 text-sm hover:bg-accent/50"
                >
                  <IconComponent name={team.icon} className="size-5" />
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
        </div>
      )}
      <CreateTeamDialog open={creating} onOpenChange={setCreating} />
    </PageContainer>
  );
};
