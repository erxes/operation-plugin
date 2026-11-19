import {
  type Icon,
  IconArrowsExchange,
  IconBrandGithub,
  IconGitPullRequest,
  IconInbox,
} from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Button, Form, Input, Label } from 'erxes-ui';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutationHandlers } from '~/lib/mutations.ts';
import { orpc } from '~/orpc.ts';
import { postManifest } from './github.ts';

/** One thing the connection does, as a line with its icon. */
const Feature = ({
  icon: FeatureIcon,
  title,
  text,
}: {
  icon: Icon;
  title: string;
  text: string;
}) => (
  <li className="flex gap-3">
    <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted">
      <FeatureIcon className="size-4" aria-hidden />
    </span>
    <span className="flex min-w-0 flex-col gap-0.5">
      <span className="text-sm font-medium">{title}</span>
      <span className="text-sm text-muted-foreground">{text}</span>
    </span>
  </li>
);

/** As GitHub allows a login, and as the API checks it. */
const LOGIN = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i;

/** The organisation name GitHub makes the app under, and the button that sends the member there. */
const ConnectForm = () => {
  const { t } = useTranslation('operation');
  const orgFieldId = useId();
  const [organization, setOrganization] = useState('');
  const login = organization.trim();
  const valid = !login || LOGIN.test(login);

  const connect = useMutation(
    orpc.github.connect.mutationOptions({
      ...useMutationHandlers([]),
      onSuccess: ({ url, manifest }) => postManifest(url, manifest),
    }),
  );

  return (
    <form
      className="flex flex-col gap-2 border-t pt-4"
      onSubmit={(event) => {
        event.preventDefault();

        if (valid) {
          connect.mutate({
            origin: window.location.origin,
            ...(login && { organization: login }),
          });
        }
      }}
    >
      <Label htmlFor={orgFieldId}>
        {t('github-organization', 'GitHub organisation (optional)')}
      </Label>
      <div className="flex flex-wrap gap-2">
        <Input
          id={orgFieldId}
          className="h-8 min-w-0 flex-1"
          placeholder="acme"
          autoComplete="off"
          spellCheck={false}
          maxLength={39}
          aria-invalid={!valid}
          value={organization}
          onChange={(event) => setOrganization(event.target.value)}
        />
        <Button type="submit" disabled={!valid || connect.isPending}>
          <IconBrandGithub className="size-4" aria-hidden />
          {connect.isPending
            ? t('github-opening', 'Opening GitHub…')
            : t('github-connect', 'Connect GitHub')}
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        {valid
          ? t(
              'github-organization-hint',
              'Leave it empty to make the app under your own GitHub account. Next, GitHub asks you to create the app and choose where to install it: about a minute.',
            )
          : t('github-organization-invalid', 'Not a GitHub organisation name.')}
      </p>
    </form>
  );
};

/** Before the organisation connects: what it gets, and the button that makes its GitHub App. */
export const ConnectSection = ({ canManage }: { canManage: boolean }) => {
  const { t } = useTranslation('operation');

  return (
    <Form.Section
      title={t('github-connect-title', 'Connect GitHub')}
      description={t(
        'github-connect-hint',
        'Operation makes a private GitHub App for your organisation. It reaches only the repositories you choose, and its keys never leave this server.',
      )}
    >
      <ul className="flex flex-col gap-4">
        <Feature
          icon={IconInbox}
          title={t('github-feature-issues', 'Issues arrive in triage')}
          text={t(
            'github-feature-issues-hint',
            "A new issue in a team's repository becomes a request to accept, or a backlog task when the team skips triage.",
          )}
        />
        <Feature
          icon={IconGitPullRequest}
          title={t('github-feature-pulls', 'Pull requests move tasks')}
          text={t(
            'github-feature-pulls-hint',
            'Name ENG-12 in a branch or title. The task starts when the pull request opens and is done when it merges.',
          )}
        />
        <Feature
          icon={IconArrowsExchange}
          title={t('github-feature-sync', 'Both ways, in seconds')}
          text={t(
            'github-feature-sync-hint',
            'Finish a task and its issue closes. Close, reopen or rename the issue and the task follows.',
          )}
        />
      </ul>
      {canManage ? (
        <ConnectForm />
      ) : (
        <p className="rounded-md border bg-muted px-3 py-2 text-sm text-muted-foreground">
          {t('github-ask-manager', 'Ask a member who manages GitHub to connect it.')}
        </p>
      )}
    </Form.Section>
  );
};
