import { IconBrandDiscord } from '@tabler/icons-react';
import { Tabs } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { Loading } from '~/components/States.tsx';
import { paths } from '~/layout/paths.ts';
import { useLive } from '~/lib/live.ts';
import { useMe } from '~/lib/me.ts';
import { orpc } from '~/orpc.ts';
import { SettingsPage } from '@/settings/SettingsPage.tsx';
import { AccountTab } from './AccountTab.tsx';
import { CustomerChannelsTab } from './CustomerChannelsTab.tsx';
import { ServersTab } from './ServersTab.tsx';

type Tab = 'servers' | 'customers' | 'account';

/**
 * Settings › Discord: the servers the organisation's bots post to, for members who manage
 * Discord, and every member's own Discord account.
 */
export const DiscordSettingsPage = () => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const [params, setParams] = useSearchParams();
  const manages = me.can('discord.manage');
  const tabs: Tab[] = manages ? ['servers', 'customers', 'account'] : ['account'];
  const tab = tabs.find((candidate) => candidate === params.get('tab')) ?? tabs[0] ?? 'account';

  useLive(['discord'], [orpc.discord.key()]);

  return (
    <SettingsPage
      crumbs={[{ label: 'Discord', to: paths.settingsDiscord, icon: IconBrandDiscord }]}
    >
      {!me.loaded ? (
        <Loading />
      ) : (
        <Tabs
          value={tab}
          onValueChange={(next: Tab) =>
            setParams(
              (current) => {
                const kept = new URLSearchParams(current);

                kept.set('tab', next);

                return kept;
              },
              { replace: true },
            )
          }
        >
          <Tabs.List variant="underline">
            {manages && (
              <>
                <Tabs.Trigger value="servers" variant="underline">
                  {t('discord-servers', 'Servers')}
                </Tabs.Trigger>
                <Tabs.Trigger value="customers" variant="underline">
                  {t('discord-customer-channels', 'Customer channels')}
                </Tabs.Trigger>
              </>
            )}
            <Tabs.Trigger value="account" variant="underline">
              {t('discord-my-account', 'My account')}
            </Tabs.Trigger>
          </Tabs.List>
          {manages && (
            <Tabs.Content value="servers" className="mt-4">
              <div className="flex flex-col gap-4">
                <ServersTab />
              </div>
            </Tabs.Content>
          )}
          {manages && (
            <Tabs.Content value="customers" className="mt-4">
              <div className="flex flex-col gap-4">
                <CustomerChannelsTab />
              </div>
            </Tabs.Content>
          )}
          <Tabs.Content value="account" className="mt-4">
            <AccountTab />
          </Tabs.Content>
        </Tabs>
      )}
    </SettingsPage>
  );
};
