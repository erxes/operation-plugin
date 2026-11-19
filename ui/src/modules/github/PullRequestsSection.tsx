import { useMutation, useQuery } from '@tanstack/react-query';
import { Form, Switch } from 'erxes-ui';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutationHandlers } from '~/lib/mutations.ts';
import type { GitHubSettings } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';

/** One way a pull request names a task, and what that does. */
const Example = ({ code, where, does }: { code: string; where: string; does: string }) => (
  <li className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-3 py-2">
    <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-sm">{code}</code>
    <span className="text-sm text-muted-foreground">{where}</span>
    <span className="ml-auto text-sm">{does}</span>
  </li>
);

/** Moving tasks with their pull requests, and how to name a task so its pull requests find it. */
export const PullRequestsSection = ({
  app,
  teamId,
  canManage,
}: {
  app: NonNullable<GitHubSettings['app']>;
  /** The team whose key the examples use: the first repository's. */
  teamId: string | undefined;
  canManage: boolean;
}) => {
  const { t } = useTranslation('operation');
  const switchId = useId();

  const team = useQuery({
    ...orpc.teams.get.queryOptions({ input: { id: teamId ?? '' } }),
    enabled: Boolean(teamId),
  });

  const update = useMutation(
    orpc.github.update.mutationOptions(useMutationHandlers([orpc.github.key()])),
  );

  const key = team.data?.key ?? 'ENG';
  const closes = t('github-closes-on-merge', 'Done when it merges');

  return (
    <Form.Section
      title={t('github-pull-requests', 'Pull requests')}
      description={t(
        'github-pull-requests-hint',
        'A pull request links every task it names, in any repository a team works in.',
      )}
    >
      <div className="flex items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <label htmlFor={switchId} className="text-sm font-medium">
            {t('github-move-tasks', 'Move tasks with their pull requests')}
          </label>
          <p className="text-sm text-muted-foreground">
            {t(
              'github-move-tasks-hint',
              'Opened: the task goes to In progress. Merged: the tasks it closes go to Done.',
            )}
          </p>
        </div>
        <Switch
          id={switchId}
          checked={app.movePullRequests}
          disabled={!canManage || update.isPending}
          onCheckedChange={(movePullRequests) => update.mutate({ movePullRequests })}
        />
      </div>
      <ul className="divide-y rounded-lg border">
        <Example
          code={`${key.toLowerCase()}-12-faster-sign-in`}
          where={t('github-in-branch', 'branch')}
          does={closes}
        />
        <Example
          code={`${key}-12 Faster sign-in`}
          where={t('github-in-title', 'title')}
          does={closes}
        />
        <Example
          code={`Fixes ${key}-12`}
          where={t('github-in-description', 'description')}
          does={closes}
        />
        <Example
          code={`Refs ${key}-12`}
          where={t('github-anywhere', 'title or description')}
          does={t('github-links-only', 'Links, leaves the task where it is')}
        />
      </ul>
      <p className="text-sm text-muted-foreground">
        {t(
          'github-branch-hint',
          'Copy branch name on a task gives the branch to start from. Closes and Resolves work as Fixes; Part of and Related to as Refs.',
        )}
      </p>
    </Form.Section>
  );
};
