import { IconExternalLink, IconPlus } from '@tabler/icons-react';
import { Alert, Avatar, Badge, buttonVariants, Form, RelativeDateDisplay } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import type { GitHubSettings } from '~/lib/types.ts';

type App = NonNullable<GitHubSettings['app']>;

/** A GitHub account's picture, square as GitHub draws organisations. */
const AccountAvatar = ({ url, login }: { url: string | null; login: string }) => (
  <Avatar corners="square" size="lg" className="shrink-0">
    {url && <Avatar.Image src={url} alt="" />}
    <Avatar.Fallback>{login.slice(0, 2).toUpperCase()}</Avatar.Fallback>
  </Avatar>
);

/** A link to GitHub drawn as a button, opening in a new tab. */
const GitHubButton = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a
    href={href}
    target="_blank"
    rel="noreferrer"
    className={buttonVariants({ variant: 'outline', size: 'sm' })}
  >
    {children}
  </a>
);

/** Whether GitHub's webhooks reach Operation: the last one's time, or that none came yet. */
const Health = ({ app }: { app: App }) => {
  const { t } = useTranslation('operation');

  return app.lastEventAt ? (
    <Badge variant="success">
      {t('github-last-event', 'Last event')}{' '}
      <RelativeDateDisplay.Value value={new Date(app.lastEventAt).toISOString()} />
    </Badge>
  ) : (
    <Badge variant="warning">{t('github-no-events', 'No events yet')}</Badge>
  );
};

/** The organisation's GitHub App and the accounts it is installed on. */
export const ConnectionSection = ({
  app,
  installations,
}: {
  app: App;
  installations: GitHubSettings['installations'];
}) => {
  const { t } = useTranslation('operation');
  const installUrl = `${app.htmlUrl}/installations/new`;

  return (
    <Form.Section
      title={t('github-connection', 'Connection')}
      description={t(
        'github-connection-hint',
        'The GitHub App Operation made for your organisation. Install it on each account whose repositories your teams work in.',
      )}
      action={<Health app={app} />}
    >
      <div className="flex flex-wrap items-center gap-3">
        <AccountAvatar url={app.ownerAvatarUrl} login={app.ownerLogin} />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-sm font-medium">{app.name}</span>
          <span className="truncate text-sm text-muted-foreground">
            {t('github-owned-by', 'Owned by @{{login}}', { login: app.ownerLogin })}
          </span>
        </div>
        <GitHubButton href={app.htmlUrl}>
          <IconExternalLink className="size-4" aria-hidden />
          {t('github-manage-app', 'Manage on GitHub')}
        </GitHubButton>
      </div>
      {installations.length === 0 ? (
        <Alert variant="warning">
          <Alert.Title>{t('github-not-installed', 'The app is not installed yet')}</Alert.Title>
          <Alert.Description>
            <span>
              {t(
                'github-not-installed-hint',
                'Install it on the account that holds your repositories, then come back here to choose them.',
              )}
            </span>
            <span className="mt-2 block">
              <GitHubButton href={installUrl}>
                {t('github-install', 'Install the app')}
              </GitHubButton>
            </span>
          </Alert.Description>
        </Alert>
      ) : (
        <ul className="divide-y rounded-lg border">
          {installations.map((installation) => (
            <li key={installation.installationId} className="flex items-center gap-3 px-3 py-2">
              <AccountAvatar
                url={installation.accountAvatarUrl}
                login={installation.accountLogin}
              />
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-medium">{installation.accountLogin}</span>
                <span className="text-sm text-muted-foreground">
                  {installation.repositorySelection === 'all'
                    ? t('github-all-repos', 'All repositories')
                    : t('github-selected-repos', 'Selected repositories')}
                </span>
              </div>
              {installation.suspendedAt && (
                <Badge variant="warning">{t('github-suspended', 'Suspended')}</Badge>
              )}
            </li>
          ))}
          <li className="flex px-3 py-2">
            <GitHubButton href={installUrl}>
              <IconPlus className="size-4" aria-hidden />
              {t('github-install-more', 'Install on another account')}
            </GitHubButton>
          </li>
        </ul>
      )}
    </Form.Section>
  );
};
