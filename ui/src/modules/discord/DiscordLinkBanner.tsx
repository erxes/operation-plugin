import { IconBrandDiscord, IconX } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, stored } from 'erxes-ui';
import { useAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { z } from 'zod';
import { paths } from '~/layout/paths.ts';
import { useMe } from '~/lib/me.ts';
import { orpc } from '~/orpc.ts';

/**
 * The banners a member dismissed, by `<member>:<team>`, kept in this browser. `stored` reads and
 * writes it safely: a browser that keeps nothing shows the banner again.
 */
const dismissedState = stored({
  key: 'erxes:operation:discord-link-banner',
  schema: z.record(z.string().max(200), z.boolean()),
  initial: {},
});

/** On a team's tasks: asks a member with no linked Discord account to link one while linking is on. */
export const DiscordLinkBanner = ({ teamId }: { teamId: string }) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const account = useQuery(orpc.discord.myAccount.queryOptions({ input: {} }));
  const [dismissed, setDismissed] = useAtom(dismissedState);
  const key = `${me.userId ?? ''}:${teamId}`;

  if (!me.userId || !account.data?.linkingEnabled || account.data.link || dismissed[key]) {
    return null;
  }

  return (
    <div className="px-4 pt-2">
      <Alert>
        <IconBrandDiscord aria-hidden />
        <Alert.Title>{t('discord-banner-title', 'Link your Discord account')}</Alert.Title>
        <Alert.Description>
          <span>
            {t(
              'discord-banner-hint',
              "This team posts to Discord. Link your account so you're mentioned when a task is assigned to you.",
            )}
          </span>
          <span className="mt-2 flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              render={<Link to={`${paths.settingsDiscord}?tab=account`} />}
            >
              {t('discord-link-account', 'Link Discord account')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setDismissed({ ...dismissed, [key]: true })}
            >
              <IconX />
              {t('dismiss', 'Dismiss')}
            </Button>
          </span>
        </Alert.Description>
      </Alert>
    </div>
  );
};
