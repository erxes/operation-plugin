import { IconCircleCheck, IconExternalLink, IconRefresh } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Alert, Button, Input, Label, Sheet, toast } from 'erxes-ui';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutationHandlers } from '~/lib/mutations.ts';
import type { DiscordBotCheck, DiscordConnection } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { BOT_PERMISSION_LABELS, DEVELOPER_PORTAL_URL, inviteUrl } from './discord.ts';
import { GuildList } from './GuildList.tsx';
import { SheetActions } from './SheetActions.tsx';

/** A link out to Discord, opening in a new tab. */
const DiscordLink = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a
    href={href}
    target="_blank"
    rel="noreferrer"
    className="inline-flex items-center gap-1 text-primary hover:underline"
  >
    {children}
    <IconExternalLink className="size-3.5" aria-hidden />
  </a>
);

/** How to make the bot and add it to a server, before its token is pasted here. */
const SetupSteps = () => {
  const { t } = useTranslation('operation');

  return (
    <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm text-muted-foreground">
      <li>
        {t(
          'discord-step-create',
          'Create an application in the Discord Developer Portal. Under Bot, reset the token and copy it.',
        )}{' '}
        <DiscordLink href={DEVELOPER_PORTAL_URL}>
          {t('discord-developer-portal', 'Discord Developer Portal')}
        </DiscordLink>
      </li>
      <li>
        {t(
          'discord-step-invite',
          'Add the bot to your server with these permissions. Once the token is checked, the link below does it for you.',
        )}
        <ul className="mt-1 flex flex-col gap-0.5">
          {BOT_PERMISSION_LABELS.map(([key, label]) => (
            <li key={key} className="flex items-center gap-1.5">
              <IconCircleCheck className="size-3.5 text-success-text" aria-hidden />
              {t(key, label)}
            </li>
          ))}
        </ul>
      </li>
      <li>
        {t(
          'discord-step-paste',
          'Paste the token here and pick the server. The token is kept in the vault and never shown again.',
        )}
      </li>
    </ol>
  );
};

type Checked = DiscordBotCheck & { token: string };

/** The bot's token and its servers, checked with Discord, then the one to connect. */
const useBotCheck = (preferredGuildId: string | undefined) => {
  const { t } = useTranslation('operation');
  const [checked, setChecked] = useState<Checked | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const check = useMutation(orpc.discord.botGuilds.mutationOptions());

  const run = (token: string) =>
    check.mutate(
      { token },
      {
        onSuccess: (result) => {
          setChecked({ ...result, token });
          setPicked(result.guilds.find((guild) => guild.id === preferredGuildId)?.id ?? null);
        },
      },
    );

  const loadMore = () => {
    if (!checked?.next) return;

    check.mutate(
      { token: checked.token, after: checked.next },
      {
        onSuccess: (page) =>
          setChecked({ ...checked, guilds: [...checked.guilds, ...page.guilds], next: page.next }),
        onError: (error) =>
          toast({
            variant: 'destructive',
            title: t('load-failed', 'This did not load'),
            description: error.message,
          }),
      },
    );
  };

  const forget = () => {
    check.reset();
    setChecked(null);
    setPicked(null);
  };

  return { checked, picked, setPicked, run, loadMore, forget, check };
};

const ConnectHeader = ({ connection }: { connection: DiscordConnection | undefined }) => {
  const { t } = useTranslation('operation');

  return (
    <Sheet.Header>
      <Sheet.Title>
        {connection
          ? t('discord-update-token-of', 'Update the bot token of {{name}}', {
              name: connection.guildName,
            })
          : t('discord-connect-server', 'Connect a Discord server')}
      </Sheet.Title>
      <Sheet.Description className="sr-only">
        {t('discord-connect-hint', 'Paste a bot token, then pick the server it posts to.')}
      </Sheet.Description>
      <Sheet.Close />
    </Sheet.Header>
  );
};

/** The bot token, and why Discord refused it when it did. */
const TokenField = ({
  token,
  error,
  onChange,
}: {
  token: string;
  error: Error | null;
  onChange: (token: string) => void;
}) => {
  const { t } = useTranslation('operation');
  const tokenId = useId();

  return (
    <>
      <div className="flex flex-col gap-2">
        <Label htmlFor={tokenId}>{t('discord-bot-token', 'Bot token')}</Label>
        <Input
          id={tokenId}
          type="password"
          autoComplete="off"
          spellCheck={false}
          placeholder={t('discord-paste-token', 'Paste the bot token')}
          value={token}
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
      {error && (
        <Alert variant="destructive">
          <Alert.Title>{t('discord-token-refused', 'Discord refused this token')}</Alert.Title>
          <Alert.Description>{error.message}</Alert.Description>
        </Alert>
      )}
    </>
  );
};

const ConnectForm = ({
  connection,
  close,
}: {
  connection: DiscordConnection | undefined;
  close: () => void;
}) => {
  const { t } = useTranslation('operation');
  const [token, setToken] = useState('');
  const bot = useBotCheck(connection?.guildId);
  const { checked, picked } = bot;

  const connect = useMutation(
    orpc.discord.connect.mutationOptions({
      ...useMutationHandlers([orpc.discord.key()]),
      onSuccess: (saved) => {
        toast({
          variant: 'success',
          title: connection
            ? t('discord-token-updated', 'The bot token is updated')
            : t('discord-server-connected', '{{name}} is connected', { name: saved.guildName }),
        });
        close();
      },
    }),
  );

  return (
    <form
      className="flex h-full min-h-0 flex-col"
      onSubmit={(event) => {
        event.preventDefault();

        if (!checked) {
          if (token.trim()) bot.run(token.trim());
        } else if (picked) {
          connect.mutate({
            token: checked.token,
            guildId: picked,
            webOrigin: window.location.origin,
          });
        }
      }}
    >
      <ConnectHeader connection={connection} />
      <Sheet.Content>
        <div className="flex flex-col gap-4">
          <SetupSteps />
          <TokenField
            token={token}
            error={checked ? null : bot.check.error}
            onChange={(next) => {
              setToken(next);
              bot.forget();
            }}
          />
          {checked && <CheckedBot checked={checked} picked={picked} bot={bot} />}
        </div>
      </Sheet.Content>
      <SheetActions
        label={
          checked
            ? connection
              ? t('discord-update-token', 'Update token')
              : t('discord-connect', 'Connect')
            : t('discord-check-token', 'Check token')
        }
        busy={bot.check.isPending || connect.isPending}
        disabled={checked ? !picked : !token.trim()}
        close={close}
      />
    </form>
  );
};

/** Who the token belongs to, the link that adds the bot, and its servers. */
const CheckedBot = ({
  checked,
  picked,
  bot,
}: {
  checked: Checked;
  picked: string | null;
  bot: ReturnType<typeof useBotCheck>;
}) => {
  const { t } = useTranslation('operation');

  const invite = (
    <DiscordLink href={inviteUrl(checked.application.id)}>
      {t('discord-invite-bot', 'Add the bot to a server')}
    </DiscordLink>
  );

  return (
    <>
      <Alert>
        <Alert.Title>
          {t('discord-bot-of', 'Bot {{bot}} of {{app}}', {
            bot: checked.bot.username,
            app: checked.application.name,
          })}
        </Alert.Title>
        <Alert.Description>
          <span>
            {checked.guilds.length === 0
              ? t('discord-no-servers', 'The bot is in no server yet. Add it, then check again.')
              : t(
                  'discord-pick-server',
                  'Pick the server to connect. Picking a connected one updates its token.',
                )}
          </span>
          <span className="mt-1 flex flex-wrap items-center gap-3 text-sm">
            {invite}
            {checked.guilds.length === 0 && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={bot.check.isPending}
                onClick={() => bot.run(checked.token)}
              >
                <IconRefresh />
                {t('discord-check-again', 'Check again')}
              </Button>
            )}
          </span>
        </Alert.Description>
      </Alert>
      {checked.guilds.length > 0 && (
        <GuildList
          guilds={checked.guilds}
          value={picked}
          onChange={bot.setPicked}
          hasMore={Boolean(checked.next)}
          loadingMore={bot.check.isPending}
          onLoadMore={bot.loadMore}
        />
      )}
    </>
  );
};

/** Connects a server with a bot token, or updates the token of `connection`. */
export const ConnectSheet = ({
  open,
  onOpenChange,
  connection,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  connection?: DiscordConnection;
}) => (
  <Sheet open={open} onOpenChange={onOpenChange}>
    <Sheet.View size="lg">
      {/* Mounted while open only, so each opening starts empty. */}
      {open && <ConnectForm connection={connection} close={() => onOpenChange(false)} />}
    </Sheet.View>
  </Sheet>
);
