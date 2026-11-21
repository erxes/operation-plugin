import { IconBrandGithub, IconLock, IconTrash } from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Button, Form, Switch, useConfirm } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Picker, type PickerOption } from '~/components/Picker.tsx';
import { ErrorState } from '~/components/States.tsx';
import { useMutationHandlers } from '~/lib/mutations.ts';
import type { GitHubRepo, GitHubSettings } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { githubWeb } from './github.ts';

/** A switch with its name beside it, saved as it flips. */
const SwitchLabel = ({
  label,
  checked,
  disabled,
  hint,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled: boolean;
  /** Why the switch is off limits, shown on hover. */
  hint?: string;
  onChange: (checked: boolean) => void;
}) => (
  <label className="flex items-center gap-2 text-sm" title={hint}>
    <Switch size="sm" checked={checked} disabled={disabled} onCheckedChange={onChange} />
    {label}
  </label>
);

const RepoRow = ({
  repo,
  teams,
  web,
  canManage,
  issuesIn,
}: {
  repo: GitHubRepo;
  teams: PickerOption[];
  web: string;
  canManage: boolean;
  /** The other repository the team opens issues in: a team opens them in one only. */
  issuesIn: GitHubRepo | undefined;
}) => {
  const { t } = useTranslation('operation');
  const { confirm } = useConfirm();
  const keys = [orpc.github.key()];
  const update = useMutation(orpc.github.updateRepo.mutationOptions(useMutationHandlers(keys)));
  const remove = useMutation(orpc.github.removeRepo.mutationOptions(useMutationHandlers(keys)));
  const RepoIcon = repo.private ? IconLock : IconBrandGithub;

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2">
      <a
        href={`${web}/${repo.fullName}`}
        target="_blank"
        rel="noreferrer"
        className="flex min-w-0 flex-1 items-center gap-2 text-sm font-medium hover:underline"
      >
        <RepoIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <span className="truncate">{repo.fullName}</span>
      </a>
      <Picker
        variant="ghost"
        className="w-44"
        label={t('team', 'Team')}
        disabled={!canManage}
        value={repo.teamId}
        options={teams}
        onChange={(teamId) => teamId && update.mutate({ id: repo.id, teamId })}
      />
      <SwitchLabel
        label={t('github-import-issues', 'Import issues')}
        checked={repo.importIssues}
        disabled={!canManage}
        onChange={(importIssues) => update.mutate({ id: repo.id, importIssues })}
      />
      <SwitchLabel
        label={t('github-create-issues', 'Open issues')}
        checked={repo.createIssues}
        disabled={!canManage || Boolean(issuesIn)}
        hint={
          issuesIn &&
          t('github-issues-in', 'The team opens issues in {{name}}', { name: issuesIn.fullName })
        }
        onChange={(createIssues) => update.mutate({ id: repo.id, createIssues })}
      />
      {canManage && (
        <Button
          variant="ghost"
          size="icon"
          className="size-8"
          aria-label={t('github-remove-repo', 'Remove {{name}}', { name: repo.fullName })}
          onClick={() =>
            void confirm({
              message: t(
                'github-remove-repo-confirm',
                'Remove {{name}}? Its issues stop reaching the team. Links on tasks stay.',
                { name: repo.fullName },
              ),
            }).then(() => remove.mutate({ id: repo.id }))
          }
        >
          <IconTrash className="size-4" />
        </Button>
      )}
    </li>
  );
};

/** Picks a repository the app reaches and the team that works in it. */
const AddRepo = ({ repos, teams }: { repos: GitHubRepo[]; teams: PickerOption[] }) => {
  const { t } = useTranslation('operation');
  const available = useQuery(orpc.github.repositories.queryOptions({ input: {} }));
  const [picked, setPicked] = useState<string | null>(null);
  const [chosenTeam, setTeamId] = useState<string | null>(null);
  // With one team there is nothing to choose.
  const teamId = chosenTeam ?? (teams.length === 1 ? (teams[0]?.value ?? null) : null);

  const add = useMutation(
    orpc.github.addRepo.mutationOptions(
      useMutationHandlers([orpc.github.key()], () => setPicked(null)),
    ),
  );

  if (available.error) {
    return <ErrorState error={available.error} retry={() => void available.refetch()} />;
  }

  const taken = new Set(repos.map((repo) => repo.repoId));
  const free = (available.data ?? []).filter((repo) => !taken.has(repo.repoId));
  const repo = free.find((candidate) => String(candidate.repoId) === picked);

  return (
    <form
      className="flex flex-wrap gap-2"
      onSubmit={(event) => {
        event.preventDefault();

        if (repo && teamId) {
          add.mutate({ ...repo, teamId, importIssues: true, createIssues: false });
        }
      }}
    >
      <Picker
        variant="outline"
        className="min-w-0 flex-1"
        label={t('github-repository', 'Repository')}
        placeholder={t('github-pick-repo', 'Choose a repository')}
        loading={available.isPending}
        empty={t(
          'github-no-free-repos',
          'Every repository the app reaches has a team. Give the app more on GitHub.',
        )}
        value={picked}
        onChange={setPicked}
        options={free.map((candidate) => ({
          value: String(candidate.repoId),
          label: candidate.fullName,
          icon: candidate.private ? <IconLock className="size-4" /> : undefined,
        }))}
      />
      <Picker
        variant="outline"
        className="w-44"
        label={t('team', 'Team')}
        placeholder={t('github-pick-team', 'Choose a team')}
        value={teamId}
        onChange={setTeamId}
        options={teams}
      />
      <Button type="submit" disabled={!repo || !teamId || add.isPending}>
        {t('github-add-repo', 'Add repository')}
      </Button>
    </form>
  );
};

/** Which team works in which repository, and what each repository does. */
export const ReposSection = ({
  settings,
  canManage,
}: {
  settings: GitHubSettings & { app: NonNullable<GitHubSettings['app']> };
  canManage: boolean;
}) => {
  const { t } = useTranslation('operation');
  const teams = useQuery(orpc.teams.list.queryOptions({ input: {} }));
  const options = (teams.data ?? []).map((team) => ({ value: team.id, label: team.name }));
  const web = githubWeb(settings.app.htmlUrl);

  return (
    <Form.Section
      title={t('github-repositories', 'Repositories')}
      description={t(
        'github-repositories-hint',
        "Each repository belongs to one team. Import issues brings its new issues to the team; Open issues opens an issue there for each of the team's new tasks.",
      )}
    >
      {settings.repos.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t(
            'github-no-repos',
            "No repositories yet. Add one and the team's issues and pull requests start arriving.",
          )}
        </p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {settings.repos.map((repo) => (
            <RepoRow
              key={repo.id}
              repo={repo}
              teams={options}
              web={web}
              canManage={canManage}
              issuesIn={settings.repos.find(
                (other) =>
                  other.id !== repo.id && other.teamId === repo.teamId && other.createIssues,
              )}
            />
          ))}
        </ul>
      )}
      {canManage && settings.installations.length > 0 && (
        <AddRepo repos={settings.repos} teams={options} />
      )}
    </Form.Section>
  );
};
