import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Sheet, toast, useConfirm } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ContactPicker } from '~/components/ContactPicker.tsx';
import { Picker } from '~/components/Picker.tsx';
import type { DiscordConnection, DiscordCustomerChannel } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { ChannelChecklist, LINK_LIMIT } from './ChannelChecklist.tsx';
import { SheetActions } from './SheetActions.tsx';

type Draft = {
  connectionId: string | null;
  companyId: string | null;
  teamId: string | null;
  channelIds: string[];
};

type Ready = Draft & { connectionId: string; companyId: string; teamId: string };

type Props = {
  connections: DiscordConnection[];
  /** Every linked customer channel: their channels can't be linked again. */
  linked: DiscordCustomerChannel[];
  /** The channel being changed; none links new ones. */
  channel?: DiscordCustomerChannel;
  /** The company a new link starts with. */
  companyId?: string;
};

const draftOf = ({ connections, channel, companyId }: Props): Draft =>
  channel
    ? {
        connectionId: channel.connectionId,
        companyId: channel.companyId,
        teamId: channel.teamId,
        channelIds: [channel.channelId],
      }
    : {
        connectionId: connections.length === 1 ? (connections[0]?.id ?? null) : null,
        companyId: companyId ?? null,
        teamId: null,
        channelIds: [],
      };

/** Why each channel can't be picked: a team posts to it, or it is linked already. */
const useUsedChannels = (linked: DiscordCustomerChannel[], editing?: DiscordCustomerChannel) => {
  const { t } = useTranslation('operation');
  const teamChannels = useQuery(orpc.discord.teamChannels.queryOptions({ input: {} }));

  return new Map([
    ...(teamChannels.data ?? []).map(
      (each) =>
        [each.channelId, t('discord-used-by-team', 'A team posts its cards here.')] as const,
    ),
    ...linked
      .filter((each) => each.id !== editing?.id)
      .map(
        (each) =>
          [each.channelId, t('discord-used-by-company', 'Linked to a company already.')] as const,
      ),
  ]);
};

/**
 * Links the checked channels, all or none. Editing links any added first, then saves the edited
 * channel, or unlinks it when unchecked.
 */
const useSubmit = (channel: DiscordCustomerChannel | undefined, close: () => void) => {
  const { t } = useTranslation('operation');
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ connectionId, companyId, teamId, channelIds }: Ready) => {
      const added = channelIds.filter((id) => id !== channel?.channelId);

      if (added.length > 0) {
        await orpc.discord.linkCustomerChannels.call({
          connectionId,
          channelIds: added,
          companyId,
          teamId,
        });
      }

      if (channel && channelIds.includes(channel.channelId)) {
        await orpc.discord.saveCustomerChannel.call({ id: channel.id, companyId, teamId });
      } else if (channel) {
        await orpc.discord.removeCustomerChannel.call({ id: channel.id });
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: orpc.discord.key() }),
    onSuccess: () => {
      toast({ title: t('discord-customer-channels-saved', 'Customer channels saved') });
      close();
    },
  });
};

/** The server, the company and the team: picking another server clears the checked channels. */
const LinkFields = ({
  connections,
  editing,
  draft,
  onChange,
}: {
  connections: DiscordConnection[];
  editing: boolean;
  draft: Draft;
  onChange: (draft: Draft) => void;
}) => {
  const { t } = useTranslation('operation');
  const teams = useQuery(orpc.teams.list.queryOptions({ input: {} }));

  return (
    <>
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">{t('discord-server', 'Server')}</span>
        <Picker
          variant="outline"
          label={t('discord-server', 'Server')}
          placeholder={t('discord-pick-server-short', 'Choose a server')}
          disabled={editing}
          value={draft.connectionId}
          options={connections.map((each) => ({ value: each.id, label: each.guildName }))}
          onChange={(next) => onChange({ ...draft, connectionId: next, channelIds: [] })}
        />
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">{t('company', 'Company')}</span>
        <ContactPicker
          kind="company"
          value={draft.companyId}
          onChange={(next) => onChange({ ...draft, companyId: next })}
        />
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">{t('team', 'Team')}</span>
        <Picker
          variant="outline"
          label={t('team', 'Team')}
          placeholder={t('discord-pick-team', 'Choose the team that gets its reports')}
          loading={teams.isPending}
          value={draft.teamId}
          options={(teams.data ?? []).map((team) => ({ value: team.id, label: team.name }))}
          onChange={(next) => onChange({ ...draft, teamId: next })}
        />
      </div>
    </>
  );
};

/** The draft, once it names a server, a company and a team, and has a channel unless editing. */
const readyOf = (draft: Draft, editing: boolean): Ready | null => {
  const { connectionId, companyId, teamId } = draft;

  if (!connectionId || !companyId || !teamId) return null;

  if (!editing && draft.channelIds.length === 0) return null;

  return { ...draft, connectionId, companyId, teamId };
};

/** Saves the draft, asking first when the edited channel is unchecked: that unlinks it. */
const useSave = (channel: DiscordCustomerChannel | undefined, close: () => void) => {
  const { t } = useTranslation('operation');
  const { confirm } = useConfirm();
  const submit = useSubmit(channel, close);

  const save = async (ready: Ready | null) => {
    if (!ready) return;

    if (channel && !ready.channelIds.includes(channel.channelId)) {
      await confirm({
        message: t('discord-unlink-confirm', 'Unlink #{{channel}}?', {
          channel: channel.channelName,
        }),
        options: {
          description: t(
            'discord-unlink-hint',
            'Its company can no longer report from it or see its tasks there.',
          ),
          okLabel: t('discord-unlink', 'Unlink'),
          variants: { ok: 'destructive' },
        },
      });
    }

    submit.mutate(ready);
  };

  return { save, submit };
};

const CustomerChannelForm = ({ close, ...props }: Props & { close: () => void }) => {
  const { t } = useTranslation('operation');
  const { connections, linked, channel } = props;
  const [draft, setDraft] = useState(() => draftOf(props));
  const used = useUsedChannels(linked, channel);
  const { save, submit } = useSave(channel, close);
  const ready = readyOf(draft, Boolean(channel));

  return (
    <form
      className="flex h-full min-h-0 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        void save(ready);
      }}
    >
      <Sheet.Header>
        <Sheet.Title>
          {channel
            ? t('discord-edit-channel', 'Edit #{{channel}}', { channel: channel.channelName })
            : t('discord-link-customer-channels', 'Link customer channels')}
        </Sheet.Title>
        <Sheet.Description className="sr-only">
          {t(
            'discord-customer-sheet-hint',
            'Choose the company, the team that gets its reports, and its channels.',
          )}
        </Sheet.Description>
        <Sheet.Close />
      </Sheet.Header>
      <Sheet.Content>
        <div className="flex flex-col gap-4">
          <LinkFields
            connections={connections}
            editing={Boolean(channel)}
            draft={draft}
            onChange={setDraft}
          />
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-medium">
              {t('discord-channels-to-link', 'Channels (up to {{limit}})', { limit: LINK_LIMIT })}
            </legend>
            <ChannelChecklist
              connectionId={draft.connectionId}
              checked={draft.channelIds}
              used={used}
              onChange={(channelIds) => setDraft({ ...draft, channelIds })}
            />
          </fieldset>
          {submit.error && (
            <Alert variant="destructive">
              <Alert.Title>{t('save-failed', 'Could not save')}</Alert.Title>
              <Alert.Description>{submit.error.message}</Alert.Description>
            </Alert>
          )}
        </div>
      </Sheet.Content>
      <SheetActions
        label={t('save', 'Save')}
        busy={submit.isPending}
        disabled={!ready}
        close={close}
      />
    </form>
  );
};

/** Links a company's channels to it and its team, or changes one. */
export const CustomerChannelSheet = ({
  open,
  onOpenChange,
  ...props
}: Props & { open: boolean; onOpenChange: (open: boolean) => void }) => (
  <Sheet open={open} onOpenChange={onOpenChange}>
    <Sheet.View size="lg">
      {/* Mounted while open only, so each opening starts from the saved channel. */}
      {open && <CustomerChannelForm {...props} close={() => onOpenChange(false)} />}
    </Sheet.View>
  </Sheet>
);
