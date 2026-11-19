import { IconBrandGithub } from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Button, Form, toast, useConfirm } from 'erxes-ui';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { ErrorState, Loading } from '~/components/States.tsx';
import { paths } from '~/layout/paths.ts';
import { useLive } from '~/lib/live.ts';
import { useMe } from '~/lib/me.ts';
import { useMutationHandlers } from '~/lib/mutations.ts';
import type { GitHubSettings } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { SettingsPage } from '@/settings/SettingsPage.tsx';
import { ConnectionSection } from './ConnectionSection.tsx';
import { ConnectSection } from './ConnectSection.tsx';
import { PullRequestsSection } from './PullRequestsSection.tsx';
import { ReposSection } from './ReposSection.tsx';

/** GitHub sends the member back with `?installed=1` once the app is installed: say so, once. */
const useInstalledNotice = () => {
  const { t } = useTranslation('operation');
  const [params, setParams] = useSearchParams();
  const installed = params.get('installed') === '1';
  // setParams changes on every render until the address drops the flag: toast the first time only.
  const shown = useRef(false);

  useEffect(() => {
    if (!installed || shown.current) return;

    shown.current = true;
    toast({
      variant: 'success',
      title: t('github-installed', 'GitHub is connected'),
      description: t('github-installed-hint', 'Now choose the repositories each team works in.'),
    });
    setParams({}, { replace: true });
  }, [installed, setParams, t]);
};

type Connected = GitHubSettings & { app: NonNullable<GitHubSettings['app']> };

const DisconnectSection = ({ app }: { app: Connected['app'] }) => {
  const { t } = useTranslation('operation');
  const { confirm } = useConfirm();

  const disconnect = useMutation(
    orpc.github.disconnect.mutationOptions({
      ...useMutationHandlers([orpc.github.key()]),
      onSuccess: ({ htmlUrl }) =>
        toast({
          title: t('github-disconnected', 'GitHub is disconnected'),
          description: t('github-delete-app', 'Delete the app on GitHub too: {{url}}', {
            url: htmlUrl,
          }),
        }),
    }),
  );

  return (
    <Form.Section
      variant="destructive"
      title={t('github-disconnect', 'Disconnect GitHub')}
      description={t(
        'github-disconnect-hint',
        'Uninstalls the app from every account and stops all syncing. Links already on tasks stay. The app itself stays on GitHub until its owner deletes it there.',
      )}
    >
      <Button
        variant="destructive"
        className="self-start"
        disabled={disconnect.isPending}
        onClick={() =>
          void confirm({
            message: t('github-disconnect-confirm', 'Disconnect {{name}} from Operation?', {
              name: app.name,
            }),
          }).then(() => disconnect.mutate({}))
        }
      >
        {t('github-disconnect', 'Disconnect GitHub')}
      </Button>
    </Form.Section>
  );
};

const ConnectedSections = ({
  settings,
  canManage,
}: {
  settings: Connected;
  canManage: boolean;
}) => (
  <>
    <ConnectionSection app={settings.app} installations={settings.installations} />
    <ReposSection settings={settings} canManage={canManage} />
    <PullRequestsSection
      app={settings.app}
      teamId={settings.repos[0]?.teamId}
      canManage={canManage}
    />
    {canManage && <DisconnectSection app={settings.app} />}
  </>
);

/** Settings › GitHub: connect once, then choose which team works in which repository. */
export const GitHubSettingsPage = () => {
  const me = useMe();
  const settings = useQuery(orpc.github.get.queryOptions({ input: {} }));
  const canManage = me.can('github.manage');

  useLive(['github'], [orpc.github.key()]);
  useInstalledNotice();

  const app = settings.data?.app;

  return (
    <SettingsPage crumbs={[{ label: 'GitHub', to: paths.settingsGitHub, icon: IconBrandGithub }]}>
      {settings.error ? (
        <ErrorState error={settings.error} retry={() => void settings.refetch()} />
      ) : !settings.data || !me.loaded ? (
        <Loading />
      ) : app ? (
        <ConnectedSections settings={{ ...settings.data, app }} canManage={canManage} />
      ) : (
        <ConnectSection canManage={canManage} />
      )}
    </SettingsPage>
  );
};
