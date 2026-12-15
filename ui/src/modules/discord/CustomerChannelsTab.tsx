import { contactQueries } from '@erxes/core-contract/client';
import { IconBrandDiscord, IconPencil, IconPlus } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Badge, Button, Collapsible, ContactLink, RecordTable, Skeleton } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState, ErrorState } from '~/components/States.tsx';
import type { DiscordConnection, DiscordCustomerChannel } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import {
  type CustomerChannelRowProps,
  useCustomerChannelColumns,
} from './customerChannelColumns.tsx';
import { CustomerChannelSheet } from './CustomerChannelSheet.tsx';

/** What the sheet opens: a channel to change, or a company to link channels to. */
type Open = { channel?: DiscordCustomerChannel; companyId?: string };

/** Why a channel's last post failed, in full, with Edit. Nothing when it posts. */
const CantPostAlert = ({
  channel,
  serverName,
  onEdit,
}: Omit<CustomerChannelRowProps, 'teamName'> & { channel: DiscordCustomerChannel }) => {
  const { t } = useTranslation('operation');

  if (!channel.lastError) return null;

  return (
    <Alert variant="destructive">
      <Alert.Title>
        {t('discord-cant-post-in', 'Can’t post in #{{channel}} on {{server}}', {
          channel: channel.channelName,
          server: serverName(channel.connectionId),
        })}
      </Alert.Title>
      <Alert.Description>
        <span>{channel.lastError}</span>
        <Button size="sm" variant="outline" onClick={() => onEdit(channel)}>
          <IconPencil />
          {t('edit', 'Edit')}
        </Button>
      </Alert.Description>
    </Alert>
  );
};

/** One company's channels, folding open and shut, with its own Add channel. */
const CompanyGroup = ({
  companyId,
  channels,
  row,
  onOpen,
}: {
  companyId: string;
  channels: DiscordCustomerChannel[];
  row: CustomerChannelRowProps;
  onOpen: (open: Open) => void;
}) => {
  const { t } = useTranslation('operation');
  const columns = useCustomerChannelColumns(row);

  return (
    <section>
      <Collapsible defaultOpen>
        <div className="flex items-center gap-2 py-2">
          <Collapsible.Trigger
            render={<Button variant="ghost" size="icon" className="size-7" />}
            aria-label={t('discord-toggle-company', 'Show or hide its channels')}
          >
            <Collapsible.TriggerIcon />
          </Collapsible.Trigger>
          <ContactLink contentType="core:company" contentId={companyId} contacts={contactQueries} />
          <Badge variant="muted">{channels.length}</Badge>
          <Button
            size="sm"
            variant="outline"
            className="ml-auto"
            onClick={() => onOpen({ companyId })}
          >
            <IconPlus className="size-4" />
            {t('discord-add-channel-short', 'Add channel')}
          </Button>
        </div>
        <Collapsible.Panel>
          <RecordTable.Provider
            columns={columns}
            data={channels}
            tableId="operation_discord_customer_channels"
          >
            <RecordTable>
              <RecordTable.Header />
              <RecordTable.Body>
                <RecordTable.RowList />
              </RecordTable.Body>
            </RecordTable>
          </RecordTable.Provider>
        </Collapsible.Panel>
      </Collapsible>
    </section>
  );
};

/** The channels by company, in the order the API lists them. */
const byCompany = (channels: DiscordCustomerChannel[]) => {
  const groups = new Map<string, DiscordCustomerChannel[]>();

  for (const channel of channels) {
    groups.set(channel.companyId, [...(groups.get(channel.companyId) ?? []), channel]);
  }

  return [...groups];
};

const Groups = ({
  channels,
  connections,
  onOpen,
}: {
  channels: DiscordCustomerChannel[];
  connections: DiscordConnection[];
  onOpen: (open: Open) => void;
}) => {
  const teams = useQuery(orpc.teams.list.queryOptions({ input: {} }));

  const row: CustomerChannelRowProps = {
    serverName: (id) => connections.find((each) => each.id === id)?.guildName ?? '',
    teamName: (id) => teams.data?.find((team) => team.id === id)?.name ?? '',
    onEdit: (channel) => onOpen({ channel }),
  };

  return (
    <div className="flex flex-col gap-3">
      {channels.map((channel) => (
        <CantPostAlert key={channel.id} channel={channel} {...row} />
      ))}
      {byCompany(channels).map(([companyId, group]) => (
        <CompanyGroup
          key={companyId}
          companyId={companyId}
          channels={group}
          row={row}
          onOpen={onOpen}
        />
      ))}
    </div>
  );
};

/**
 * Settings › Discord › Customer channels: the channels each company reports from with
 * `/triage new` and reads its tasks in with `/tasks`, and the team that gets the reports.
 */
export const CustomerChannelsTab = () => {
  const { t } = useTranslation('operation');
  const channels = useQuery(orpc.discord.customerChannels.queryOptions({ input: {} }));
  const connections = useQuery(orpc.discord.connections.queryOptions({ input: {} }));
  const [sheet, setSheet] = useState<Open | null>(null);
  const error = channels.error ?? connections.error;

  if (error) {
    return (
      <ErrorState
        error={error}
        retry={() => {
          void channels.refetch();
          void connections.refetch();
        }}
      />
    );
  }

  if (!channels.data || !connections.data) {
    return (
      <div className="flex flex-col gap-2" aria-busy>
        {[0, 1].map((index) => (
          <Skeleton key={index} className="h-12" />
        ))}
      </div>
    );
  }

  const linkButton = (
    <Button disabled={connections.data.length === 0} onClick={() => setSheet({})}>
      <IconPlus />
      {t('discord-link-customer-channels', 'Link customer channels')}
    </Button>
  );

  return (
    <>
      {channels.data.length === 0 ? (
        <EmptyState
          icon={<IconBrandDiscord />}
          title={t('discord-no-customer-channels', 'No customer channels yet')}
          description={
            connections.data.length === 0
              ? t(
                  'discord-customer-channels-connect-first',
                  'Connect a Discord server first, in the Servers tab.',
                )
              : t(
                  'discord-no-customer-channels-hint',
                  'Link a company’s Discord channel and its people can report issues with /triage new and see their tasks with /tasks. Their reports go to the team you choose.',
                )
          }
          action={linkButton}
        />
      ) : (
        <>
          <div className="flex justify-end">{linkButton}</div>
          <Groups channels={channels.data} connections={connections.data} onOpen={setSheet} />
        </>
      )}
      <CustomerChannelSheet
        open={sheet !== null}
        onOpenChange={(open) => !open && setSheet(null)}
        connections={connections.data}
        linked={channels.data}
        channel={sheet?.channel}
        companyId={sheet?.companyId}
      />
    </>
  );
};
