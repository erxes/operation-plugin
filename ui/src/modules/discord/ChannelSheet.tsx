import { useMutation, useQuery, skipToken } from '@tanstack/react-query';
import { Label, Sheet, Switch } from 'erxes-ui';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Picker } from '~/components/Picker.tsx';
import { RowError } from '~/components/States.tsx';
import { useMutationHandlers } from '~/lib/mutations.ts';
import type { DiscordConnection, DiscordTeamChannel } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { ChannelEvents, type EventSettings } from './ChannelEvents.tsx';
import { DEFAULT_EVENTS } from './discord.ts';
import { SheetActions } from './SheetActions.tsx';

/**
 * The connected server's text channels. One the team posts to already is left out, and so is one
 * linked to a company: team cards must never reach a customer.
 */
const ChannelPicker = ({
  connectionId,
  value,
  taken,
  onChange,
}: {
  connectionId: string | null;
  value: string | null;
  taken: Set<string>;
  onChange: (channel: { id: string; name: string } | null) => void;
}) => {
  const { t } = useTranslation('operation');
  const input = connectionId ? { connectionId } : skipToken;
  const channels = useQuery(orpc.discord.channels.queryOptions({ input }));
  const customers = useQuery(orpc.discord.customerChannels.queryOptions({ input }));
  const error = channels.error ?? customers.error;

  if (error) {
    return (
      <RowError
        error={error}
        retry={() => {
          void channels.refetch();
          void customers.refetch();
        }}
      />
    );
  }

  const customer = new Set((customers.data ?? []).map((each) => each.channelId));

  const free = (channels.data ?? []).filter(
    (channel) => !taken.has(channel.id) && !customer.has(channel.id),
  );

  return (
    <Picker
      variant="outline"
      label={t('discord-channel', 'Channel')}
      placeholder={t('discord-pick-channel', 'Choose a channel')}
      disabled={!connectionId}
      loading={Boolean(connectionId) && (channels.isPending || customers.isPending)}
      empty={t('discord-no-channels', 'The bot sees no text channel it can post to here.')}
      value={value}
      options={free.map((channel) => ({ value: channel.id, label: `#${channel.name}` }))}
      onChange={(id) => onChange(free.find((channel) => channel.id === id) ?? null)}
    />
  );
};

type Draft = EventSettings & {
  connectionId: string | null;
  channelId: string | null;
  isActive: boolean;
};

/** The saved channel, or a new one on the only server, posting every card event and pinging nobody. */
const draftOf = (
  channel: DiscordTeamChannel | undefined,
  connections: DiscordConnection[],
): Draft =>
  channel
    ? {
        connectionId: channel.connectionId,
        channelId: channel.channelId,
        events: channel.events,
        mention: channel.mention,
        mentionEvents: channel.mentionEvents,
        isActive: channel.isActive,
      }
    : {
        connectionId: connections.length === 1 ? (connections[0]?.id ?? null) : null,
        channelId: null,
        events: DEFAULT_EVENTS,
        mention: 'none',
        mentionEvents: [],
        isActive: true,
      };

type Props = {
  teamId: string;
  connections: DiscordConnection[];
  /** The channel being changed; none adds one. */
  channel?: DiscordTeamChannel;
  /** The team's other channels, which the picker leaves out. */
  taken: Set<string>;
};

/** The server, then one of its channels: picking another server clears the channel. */
const WhereFields = ({
  connections,
  connectionId,
  channelId,
  taken,
  onChange,
}: {
  connections: DiscordConnection[];
  connectionId: string | null;
  channelId: string | null;
  taken: Set<string>;
  onChange: (where: Pick<Draft, 'connectionId' | 'channelId'>) => void;
}) => {
  const { t } = useTranslation('operation');

  return (
    <>
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">{t('discord-server', 'Server')}</span>
        <Picker
          variant="outline"
          label={t('discord-server', 'Server')}
          placeholder={t('discord-pick-server-short', 'Choose a server')}
          value={connectionId}
          options={connections.map((each) => ({ value: each.id, label: each.guildName }))}
          onChange={(next) => onChange({ connectionId: next, channelId: null })}
        />
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">{t('discord-channel', 'Channel')}</span>
        <ChannelPicker
          key={connectionId}
          connectionId={connectionId}
          value={channelId}
          taken={taken}
          onChange={(picked) => onChange({ connectionId, channelId: picked?.id ?? null })}
        />
      </div>
    </>
  );
};

const ChannelForm = ({
  teamId,
  connections,
  channel,
  taken,
  close,
}: Props & { close: () => void }) => {
  const { t } = useTranslation('operation');
  const activeId = useId();
  const [draft, setDraft] = useState(() => draftOf(channel, connections));
  const { connectionId, channelId } = draft;

  const save = useMutation(
    orpc.discord.saveTeamChannel.mutationOptions(useMutationHandlers([orpc.discord.key()], close)),
  );

  return (
    <form
      className="flex h-full min-h-0 flex-col"
      onSubmit={(event) => {
        event.preventDefault();

        if (connectionId && channelId && draft.events.length > 0) {
          save.mutate({
            ...(channel && { id: channel.id }),
            teamId,
            connectionId,
            channelId,
            events: draft.events,
            mention: draft.mention,
            mentionEvents: draft.mentionEvents,
            isActive: draft.isActive,
          });
        }
      }}
    >
      <Sheet.Header>
        <Sheet.Title>
          {channel
            ? t('discord-edit-channel', 'Edit #{{channel}}', { channel: channel.channelName })
            : t('discord-add-channel', 'Add a Discord channel')}
        </Sheet.Title>
        <Sheet.Description className="sr-only">
          {t('discord-channel-sheet-hint', 'Choose where the team posts and which events.')}
        </Sheet.Description>
        <Sheet.Close />
      </Sheet.Header>
      <Sheet.Content>
        <div className="flex flex-col gap-4">
          <WhereFields
            connections={connections}
            connectionId={connectionId}
            channelId={channelId}
            taken={taken}
            onChange={(where) => setDraft({ ...draft, ...where })}
          />
          <ChannelEvents
            value={draft}
            channelName={channel?.channelName ?? null}
            onChange={(events) => setDraft({ ...draft, ...events })}
          />
          <div className="flex items-center gap-2">
            <Switch
              id={activeId}
              size="sm"
              checked={draft.isActive}
              onCheckedChange={(isActive) => setDraft({ ...draft, isActive })}
            />
            <Label htmlFor={activeId}>{t('discord-post-now', 'Post to this channel')}</Label>
          </div>
        </div>
      </Sheet.Content>
      <SheetActions
        label={t('save', 'Save')}
        busy={save.isPending}
        disabled={!connectionId || !channelId || draft.events.length === 0}
        close={close}
      />
    </form>
  );
};

/** Adds a channel the team posts to, or changes one. */
export const ChannelSheet = ({
  open,
  onOpenChange,
  ...props
}: Props & { open: boolean; onOpenChange: (open: boolean) => void }) => (
  <Sheet open={open} onOpenChange={onOpenChange}>
    <Sheet.View size="lg">
      {/* Mounted while open only, so each opening starts from the saved channel. */}
      {open && <ChannelForm {...props} close={() => onOpenChange(false)} />}
    </Sheet.View>
  </Sheet>
);
