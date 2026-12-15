import { IconBrandDiscord, IconPlus } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Button, Form, Skeleton } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { EmptyState, ErrorState } from '~/components/States.tsx';
import { paths } from '~/layout/paths.ts';
import { useLive } from '~/lib/live.ts';
import type { DiscordConnection, DiscordTeamChannel } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { ChannelCard } from './ChannelCard.tsx';
import { ChannelSheet } from './ChannelSheet.tsx';
import { TeamDiscordMembers } from './TeamDiscordMembers.tsx';

const Channels = ({
  teamId,
  connections,
  channels,
}: {
  teamId: string;
  connections: DiscordConnection[];
  channels: DiscordTeamChannel[];
}) => {
  const { t } = useTranslation('operation');
  // The channel being changed; an empty object adds one, null keeps the sheet shut.
  const [sheet, setSheet] = useState<{ channel?: DiscordTeamChannel } | null>(null);
  const editing = sheet?.channel;

  return (
    <Form.Section
      title={t('discord-channels', 'Discord channels')}
      description={t(
        'discord-channels-hint',
        "Post this team's triage and task updates to Discord channels, each with its own events.",
      )}
      action={
        <Button size="sm" variant="outline" onClick={() => setSheet({})}>
          <IconPlus className="size-4" />
          {t('discord-add-channel-short', 'Add channel')}
        </Button>
      }
    >
      {channels.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t(
            'discord-no-team-channels',
            'No channels yet. Add one and the team’s new triage, accepted and declined requests, assignments and completed tasks show up there.',
          )}
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {channels.map((channel) => (
            <ChannelCard
              key={channel.id}
              channel={channel}
              connection={connections.find((each) => each.id === channel.connectionId)}
              onEdit={() => setSheet({ channel })}
            />
          ))}
        </ul>
      )}
      <ChannelSheet
        open={sheet !== null}
        onOpenChange={(open) => !open && setSheet(null)}
        teamId={teamId}
        connections={connections}
        channel={editing}
        taken={
          new Set(channels.filter((each) => each.id !== editing?.id).map((each) => each.channelId))
        }
      />
    </Form.Section>
  );
};

/** Team settings › Discord: the channels the team's cards go to. */
export const TeamDiscordSection = ({ teamId }: { teamId: string }) => {
  const { t } = useTranslation('operation');
  const connections = useQuery(orpc.discord.connections.queryOptions({ input: {} }));
  const channels = useQuery(orpc.discord.teamChannels.queryOptions({ input: { teamId } }));

  useLive(['discord'], [orpc.discord.key()]);

  const error = connections.error ?? channels.error;

  if (error) {
    return (
      <ErrorState
        error={error}
        retry={() => {
          void connections.refetch();
          void channels.refetch();
        }}
      />
    );
  }

  if (!connections.data || !channels.data) {
    return <Skeleton className="h-40 w-full" />;
  }

  if (connections.data.length === 0 && channels.data.length === 0) {
    return (
      <EmptyState
        icon={<IconBrandDiscord />}
        title={t('discord-not-connected', 'Discord is not connected')}
        description={t(
          'discord-not-connected-hint',
          'Connect a Discord server in settings first, then choose the channels this team posts to.',
        )}
        action={
          <Button render={<Link to={paths.settingsDiscord} />}>
            {t('discord-open-settings', 'Open Discord settings')}
          </Button>
        }
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <Channels teamId={teamId} connections={connections.data} channels={channels.data} />
      <TeamDiscordMembers teamId={teamId} />
    </div>
  );
};
