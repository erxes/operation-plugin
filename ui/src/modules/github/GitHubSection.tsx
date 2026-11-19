import { IconBrandGithub, IconCircleDot, IconGitBranch, IconLink } from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Button, Command, Input, PanelSection, Popover } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useClipboard } from '~/lib/clipboard.ts';
import { useLive } from '~/lib/live.ts';
import { useMutationHandlers } from '~/lib/mutations.ts';
import type { GitHubLinks, Task } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { notAccepted } from '~/modules/triages/record/triageRecord.ts';
import { addOperationStyles } from '~/pluginStyles.ts';
import { branchName } from './github.ts';
import { LinkRow } from './LinkRow.tsx';

// Core's panel can show a task outside Operation's pages, so the section brings its own classes.
addOperationStyles();

const keys = [orpc.github.key()];

/** Opens the task's issue: at once with one repository, or in the one the member picks. */
const CreateIssue = ({ taskId, repos }: { taskId: string; repos: GitHubLinks['repos'] }) => {
  const { t } = useTranslation('operation');
  const [open, setOpen] = useState(false);

  const create = useMutation(
    orpc.github.createIssue.mutationOptions(useMutationHandlers(keys, () => setOpen(false))),
  );

  const label = create.isPending
    ? t('github-creating-issue', 'Opening issue…')
    : t('github-create-issue', 'Create issue');

  if (repos.length === 1 && repos[0]) {
    const [repo] = repos;

    return (
      <Button
        variant="outline"
        size="sm"
        disabled={create.isPending}
        title={repo.fullName}
        onClick={() => create.mutate({ taskId, repoId: repo.id })}
      >
        <IconCircleDot className="size-4" aria-hidden />
        {label}
      </Button>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Popover.Trigger render={<Button variant="outline" size="sm" disabled={create.isPending} />}>
        <IconCircleDot className="size-4" aria-hidden />
        {label}
      </Popover.Trigger>
      <Popover.Content variant="flush" align="start" className="min-w-64">
        <Command>
          <Command.List>
            <Command.Group heading={t('github-create-issue-in', 'Create the issue in')}>
              {repos.map((repo) => (
                <Command.Item
                  key={repo.id}
                  value={repo.fullName}
                  onSelect={() => create.mutate({ taskId, repoId: repo.id })}
                >
                  {repo.fullName}
                </Command.Item>
              ))}
            </Command.Group>
          </Command.List>
        </Command>
      </Popover.Content>
    </Popover>
  );
};

/** Links an issue or pull request by its address on GitHub. */
const LinkByUrl = ({ taskId }: { taskId: string }) => {
  const { t } = useTranslation('operation');
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState('');

  const link = useMutation(
    orpc.github.link.mutationOptions(
      useMutationHandlers(keys, () => {
        setUrl('');
        setOpen(false);
      }),
    ),
  );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Popover.Trigger render={<Button variant="ghost" size="sm" />}>
        <IconLink className="size-4" aria-hidden />
        {t('github-link', 'Link')}
      </Popover.Trigger>
      <Popover.Content align="start" className="w-80">
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();

            if (url.trim()) link.mutate({ taskId, url: url.trim() });
          }}
        >
          <Input
            aria-label={t('github-link-url', 'Issue or pull request address')}
            placeholder="https://github.com/acme/web/pull/42"
            className="h-8"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
          />
          <Button type="submit" size="sm" disabled={!url.trim() || link.isPending}>
            {t('github-link-submit', 'Link to this task')}
          </Button>
        </form>
      </Popover.Content>
    </Popover>
  );
};

/** What the member can do: copy the branch to start from, open the issue, link one by hand. */
const TaskActions = ({
  task,
  teamKey,
  data,
}: {
  task: Task;
  teamKey: string;
  data: GitHubLinks;
}) => {
  const { t } = useTranslation('operation');
  const copy = useClipboard();
  const hasIssue = data.links.some((link) => link.kind === 'issue');

  return (
    <div className="flex flex-wrap items-center gap-1 px-1">
      <Button
        variant="ghost"
        size="sm"
        onClick={() => void copy(branchName(teamKey, task.number, task.name))}
      >
        <IconGitBranch className="size-4" aria-hidden />
        {t('github-copy-branch', 'Copy branch name')}
      </Button>
      {data.connected && !hasIssue && data.repos.length > 0 && (
        <CreateIssue taskId={task.id} repos={data.repos} />
      )}
      {data.connected && <LinkByUrl taskId={task.id} />}
    </div>
  );
};

/** The links, or a line saying how a task gets some. */
const Links = ({ data, canUnlink }: { data: GitHubLinks; canUnlink: boolean }) => {
  const { t } = useTranslation('operation');

  if (data.links.length === 0) {
    return (
      <p className="px-2 text-sm text-muted-foreground">
        {t(
          'github-no-links',
          'No issue or pull request yet. Name the task in a branch to link one.',
        )}
      </p>
    );
  }

  return (
    <ul className="flex flex-col">
      {data.links.map((link) => (
        <LinkRow key={link.id} link={link} canUnlink={canUnlink} />
      ))}
    </ul>
  );
};

/** A task's GitHub section in core's panel, live as GitHub changes it. Hidden until connected. */
export const TaskGitHub = ({
  task,
  teamKey,
  disabled,
}: {
  task: Task;
  teamKey: string;
  disabled: boolean;
}) => {
  const input = { taskId: task.id };
  const links = useQuery(orpc.github.taskLinks.queryOptions({ input }));

  useLive([`github.${task.id}`, 'github'], [orpc.github.taskLinks.key({ input })]);

  if (!links.data || (!links.data.connected && links.data.links.length === 0)) return null;

  return (
    <PanelSection title="GitHub" icon={IconBrandGithub} nested>
      <div className="flex flex-col gap-2">
        <Links data={links.data} canUnlink={!disabled} />
        {!disabled && <TaskActions task={task} teamKey={teamKey} data={links.data} />}
      </div>
    </PanelSection>
  );
};

/** A triage request's issue, read-only: accepting it moves the link to the task. */
export const TriageGitHub = ({ triageId }: { triageId: string }) => {
  const input = { triageId };

  // Accepting the request removes it, so its links are asked for no more (they move to the task).
  const links = useQuery({
    ...orpc.github.triageLinks.queryOptions({ input }),
    enabled: notAccepted(triageId),
  });

  useLive([`github.${triageId}`], [orpc.github.triageLinks.key({ input })]);

  if (!links.data || links.data.links.length === 0) return null;

  return (
    <PanelSection title="GitHub" icon={IconBrandGithub} nested>
      <Links data={links.data} canUnlink={false} />
    </PanelSection>
  );
};
