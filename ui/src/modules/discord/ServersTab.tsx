import { IconBrandDiscord, IconKey, IconPlus } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, RecordTable, Skeleton } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState, ErrorState } from '~/components/States.tsx';
import type { DiscordConnection } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { CommandsFailedAlert } from './CommandState.tsx';
import { ConnectSheet } from './ConnectSheet.tsx';
import { MemberLinkingSheet } from './MemberLinkingSheet.tsx';
import { type ServerRowProps, useServerColumns } from './serverColumns.tsx';

type Open = Omit<ServerRowProps, 'customersOf'>;

/** Why a server's bot stopped working, in full, with Update token. Nothing while it works. */
const BrokenAlert = ({ connection, onUpdateToken }: Open & { connection: DiscordConnection }) => {
  const { t } = useTranslation('operation');

  if (connection.status === 'active') return null;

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
        <Button size="sm" variant="outline" onClick={() => onUpdateToken(connection)}>
          <IconKey />
          {t('discord-update-token', 'Update token')}
        </Button>
      </Alert.Description>
    </Alert>
  );
};

const ServersTable = ({ connections, ...open }: Open & { connections: DiscordConnection[] }) => {
  const customers = useQuery(orpc.discord.customerChannels.queryOptions({ input: {} }));

  const customersOf = (connectionId: string) =>
    (customers.data ?? []).filter((each) => each.connectionId === connectionId).length;

  const columns = useServerColumns({ ...open, customersOf });

  return (
    <>
      {connections.map((connection) => (
        <BrokenAlert key={`broken-${connection.id}`} connection={connection} {...open} />
      ))}
      {connections.map((connection) => (
        <CommandsFailedAlert key={`commands-${connection.id}`} connection={connection} />
      ))}
      <RecordTable.Provider
        columns={columns}
        data={connections}
        stickyColumns={['more', 'server']}
        tableId="operation_discord_servers"
      >
        <RecordTable>
          <RecordTable.Header />
          <RecordTable.Body>
            <RecordTable.RowList />
          </RecordTable.Body>
        </RecordTable>
      </RecordTable.Provider>
    </>
  );
};

/** Settings › Discord › Servers: the servers the organisation's bots post to. */
export const ServersTab = () => {
  const { t } = useTranslation('operation');
  const connections = useQuery(orpc.discord.connections.queryOptions({ input: {} }));
  // The server whose token is being updated; null connects a new one.
  const [sheet, setSheet] = useState<{ connection?: DiscordConnection } | null>(null);
  // The server whose member linking is open, by id, so the sheet shows it as it changes.
  const [linkingId, setLinkingId] = useState<string | null>(null);
  const linking = connections.data?.find((connection) => connection.id === linkingId) ?? null;

  const connectButton = (
    <Button onClick={() => setSheet({})}>
      <IconPlus />
      {t('discord-connect-server', 'Connect a Discord server')}
    </Button>
  );

  return (
    <>
      {connections.error ? (
        <ErrorState error={connections.error} retry={() => void connections.refetch()} />
      ) : connections.isPending ? (
        <div className="flex flex-col gap-2" aria-busy>
          {[0, 1].map((index) => (
            <Skeleton key={index} className="h-12" />
          ))}
        </div>
      ) : connections.data.length === 0 ? (
        <EmptyState
          icon={<IconBrandDiscord />}
          title={t('discord-no-connections', 'No Discord servers yet')}
          description={t(
            'discord-no-connections-hint',
            'Connect a server with a bot, then choose the channels each team posts its triage and task updates to.',
          )}
          action={connectButton}
        />
      ) : (
        <>
          <div className="flex justify-end">{connectButton}</div>
          <ServersTable
            connections={connections.data}
            onUpdateToken={(connection) => setSheet({ connection })}
            onMemberLinking={(connection) => setLinkingId(connection.id)}
          />
        </>
      )}
      <ConnectSheet
        open={sheet !== null}
        onOpenChange={(open) => !open && setSheet(null)}
        connection={sheet?.connection}
      />
      <MemberLinkingSheet
        connection={linking}
        onOpenChange={(open) => !open && setLinkingId(null)}
      />
    </>
  );
};
