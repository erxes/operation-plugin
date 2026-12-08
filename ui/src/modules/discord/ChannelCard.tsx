import { IconAt, IconPencil, IconSend, IconTrash } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import {
  Alert,
  Badge,
  Button,
  buttonVariants,
  RelativeDateDisplay,
  toast,
  useConfirm,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { paths } from '~/layout/paths.ts';
import { useMutationHandlers } from '~/lib/mutations.ts';
import type { DiscordConnection, DiscordTeamChannel } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { EVENT_OPTIONS, MENTION_OPTIONS } from './discord.ts';
import { GuildIcon } from './GuildList.tsx';

/** Why the channel may not be posting: a broken bot, or the last post that failed. */
const DeliveryAlert = ({
  channel,
  connection,
}: {
  channel: DiscordTeamChannel;
  connection: DiscordConnection | undefined;
}) => {
  const { t } = useTranslation('operation');

  if (connection?.status === 'broken') {
    return (
      <Alert variant="destructive">
        <Alert.Title>
          {t('discord-connection-broken', 'The bot of {{name}} stopped working', {
            name: connection.guildName,
          })}
        </Alert.Title>
        <Alert.Description>
          <span>
            {connection.statusReason ??
              t('discord-connection-broken-hint', 'Update its token in Discord settings.')}
          </span>
          <span>
            {t(
              'discord-channel-broken-hint',
              'Nothing posts to this channel until the token is updated in Settings › Discord › Servers.',
            )}
          </span>
          <Link
            to={`${paths.settingsDiscord}?tab=servers`}
            className={buttonVariants({ variant: 'outline', size: 'sm', className: 'mt-2' })}
          >
            {t('discord-open-servers', 'Open Discord servers')}
          </Link>
        </Alert.Description>
      </Alert>
    );
  }

  return channel.lastError ? (
    <Alert variant="warning">
      <Alert.Title>{t('discord-last-error', 'The last message failed')}</Alert.Title>
      <Alert.Description>{channel.lastError}</Alert.Description>
    </Alert>
  ) : null;
};

type CardProps = {
  channel: DiscordTeamChannel;
  connection: DiscordConnection | undefined;
  onEdit: () => void;
};

/** Send test, Edit and Remove. A broken or missing server can't take a test. */
const ChannelActions = ({ channel, connection, onEdit }: CardProps) => {
  const { t } = useTranslation('operation');
  const { confirm } = useConfirm();
  const keys = [orpc.discord.key()];

  const remove = useMutation(
    orpc.discord.removeTeamChannel.mutationOptions(useMutationHandlers(keys)),
  );

  const test = useMutation(
    orpc.discord.sendTestMessage.mutationOptions({
      ...useMutationHandlers(keys),
      onSuccess: () =>
        toast({
          variant: 'success',
          title: t('discord-test-sent', 'Test message sent'),
          description: t('discord-test-sent-hint', 'Check #{{channel}} in Discord.', {
            channel: channel.channelName,
          }),
        }),
    }),
  );

  return (
    <>
      <Button
        size="sm"
        variant="outline"
        disabled={test.isPending || connection?.status !== 'active'}
        onClick={() => test.mutate({ id: channel.id })}
      >
        <IconSend className="size-4" />
        {t('discord-send-test', 'Send test')}
      </Button>
      <Button size="sm" variant="outline" onClick={onEdit}>
        <IconPencil className="size-4" />
        {t('edit', 'Edit')}
      </Button>
      <Button
        size="sm"
        variant="ghost"
        disabled={remove.isPending}
        onClick={() =>
          void confirm({
            message: t(
              'discord-remove-channel-confirm',
              "Stop posting this team's updates to #{{channel}}? Messages already posted stay in Discord.",
              { channel: channel.channelName },
            ),
          }).then(() => remove.mutate({ id: channel.id }))
        }
      >
        <IconTrash className="size-4" />
        {t('discord-remove', 'Remove')}
      </Button>
    </>
  );
};

/** Active, Off, or Broken while its server's bot can't post. */
const StatusBadge = ({ channel, connection }: Omit<CardProps, 'onEdit'>) => {
  const { t } = useTranslation('operation');

  if (connection?.status === 'broken') {
    return <Badge variant="destructive">{t('discord-broken', 'Broken')}</Badge>;
  }

  return (
    <Badge variant={channel.isActive ? 'success' : 'secondary'}>
      {channel.isActive ? t('discord-active', 'Active') : t('discord-off', 'Off')}
    </Badge>
  );
};

/** "@here on Task assigned, Task moved", or nothing when the channel pings nobody. */
const MentionLine = ({ channel }: { channel: DiscordTeamChannel }) => {
  const { t } = useTranslation('operation');
  const mention = MENTION_OPTIONS.find((option) => option.value === channel.mention);

  const events = EVENT_OPTIONS.filter((option) => channel.mentionEvents.includes(option.value)).map(
    (option) => t(option.label[0], option.label[1]),
  );

  if (channel.mention === 'none' || !mention || events.length === 0) return null;

  return (
    <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
      <IconAt className="size-3.5 shrink-0" />
      <span>
        {t('discord-mention-summary', '{{mention}} on {{events}}', {
          mention: t(mention.label[0], mention.label[1]),
          events: events.join(', '),
        })}
      </span>
    </p>
  );
};

/** One channel the team posts to: where, which events, and whether the last post went through. */
export const ChannelCard = (props: CardProps) => {
  const { t } = useTranslation('operation');
  const { channel, connection } = props;

  return (
    <li className="flex flex-col gap-3 rounded-lg border p-4">
      <div className="flex items-center gap-3">
        {connection && <GuildIcon name={connection.guildName} url={connection.guildIconUrl} />}
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-sm font-medium">#{channel.channelName}</span>
          <span className="truncate text-sm text-muted-foreground">
            {connection?.guildName ?? t('discord-server-gone', 'Server no longer connected')}
          </span>
        </div>
        <StatusBadge channel={channel} connection={connection} />
      </div>
      <ul className="flex flex-wrap gap-1.5" aria-label={t('discord-events', 'Events')}>
        {EVENT_OPTIONS.filter((option) => channel.events.includes(option.value)).map((option) => (
          <li key={option.value}>
            <Badge variant="secondary">{t(option.label[0], option.label[1])}</Badge>
          </li>
        ))}
      </ul>
      <MentionLine channel={channel} />
      <DeliveryAlert channel={channel} connection={connection} />
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex-1 text-xs text-muted-foreground">
          {channel.lastSentAt ? (
            <>
              {t('discord-last-sent', 'Last message sent')}{' '}
              <RelativeDateDisplay.Value value={new Date(channel.lastSentAt).toISOString()} />
            </>
          ) : (
            t('discord-nothing-sent', 'Nothing sent yet')
          )}
        </span>
        <ChannelActions {...props} />
      </div>
    </li>
  );
};
