import {
  type Icon,
  IconBrandDiscord,
  IconCalendarPlus,
  IconKey,
  IconRobot,
  IconSlash,
  IconTrash,
  IconUserCheck,
} from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import {
  Badge,
  DropdownMenu,
  RecordTable,
  type RecordTableColumnDef,
  RecordTableInlineCell,
  RelativeDateDisplay,
  Spinner,
  toast,
  useConfirm,
} from 'erxes-ui';
import type { ComponentType, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutationHandlers } from '~/lib/mutations.ts';
import type { DiscordConnection } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { CommandBadge, useCommandAction } from './CommandState.tsx';
import { GuildIcon } from './GuildList.tsx';
import { LinkingBadge } from './MemberLinkingSheet.tsx';

/** What a server's row opens, and how many customer channels each server has. */
export type ServerRowProps = {
  onUpdateToken: (connection: DiscordConnection) => void;
  onMemberLinking: (connection: DiscordConnection) => void;
  customersOf: (connectionId: string) => number;
};

type CellProps = ServerRowProps & { connection: DiscordConnection };

/**
 * A server's menu: slash commands, member linking, update its token, or disconnect it. A server
 * with customer channels can't be disconnected until they are unlinked.
 */
const ActionsCell = ({ connection, customersOf, onUpdateToken, onMemberLinking }: CellProps) => {
  const { t } = useTranslation('operation');
  const { confirm } = useConfirm();
  const commands = useCommandAction(connection);
  const customerChannels = customersOf(connection.id);

  const disconnect = useMutation(
    orpc.discord.disconnect.mutationOptions({
      ...useMutationHandlers([orpc.discord.key()]),
      onSuccess: () =>
        toast({
          title: t('discord-disconnected', '{{name}} is disconnected', {
            name: connection.guildName,
          }),
        }),
    }),
  );

  return (
    <DropdownMenu>
      <DropdownMenu.Trigger
        render={
          <RecordTable.MoreButton
            aria-label={t('discord-server-actions', 'Actions for {{name}}', {
              name: connection.guildName,
            })}
          />
        }
      />
      <DropdownMenu.Content align="start" className="w-56">
        <DropdownMenu.Item disabled={commands.disabled} onClick={() => void commands.run()}>
          <IconSlash className="size-4" />
          {commands.state === 'on'
            ? t('discord-commands-turn-off', 'Turn off slash commands')
            : t('discord-commands-turn-on', 'Turn on slash commands')}
        </DropdownMenu.Item>
        <DropdownMenu.Item onClick={() => onMemberLinking(connection)}>
          <IconUserCheck className="size-4" />
          {t('discord-member-linking', 'Member linking')}
        </DropdownMenu.Item>
        <DropdownMenu.Item onClick={() => onUpdateToken(connection)}>
          <IconKey className="size-4" />
          {t('discord-update-token', 'Update token')}
        </DropdownMenu.Item>
        <DropdownMenu.Item
          variant="destructive"
          disabled={disconnect.isPending || customerChannels > 0}
          onClick={() =>
            void confirm({
              message: t(
                'discord-disconnect-confirm',
                'Disconnect {{name}}? Its team channels stop posting and are removed. Messages already posted stay in Discord.',
                { name: connection.guildName },
              ),
            }).then(() => disconnect.mutate({ id: connection.id }))
          }
        >
          <IconTrash className="size-4" />
          <span className="flex flex-col">
            {t('discord-disconnect', 'Disconnect')}
            {customerChannels > 0 && (
              <span className="text-xs text-muted-foreground">
                {t(
                  'discord-disconnect-customers-first',
                  'Unlink its customer channels first, in the Customer channels tab.',
                )}
              </span>
            )}
          </span>
        </DropdownMenu.Item>
      </DropdownMenu.Content>
    </DropdownMenu>
  );
};

/** The server's name, and Broken when its bot stopped working; why shows above the table. */
const ServerCell = ({ connection }: CellProps) => {
  const { t } = useTranslation('operation');

  return (
    <RecordTableInlineCell>
      <span className="flex min-w-0 items-center gap-2">
        <GuildIcon name={connection.guildName} url={connection.guildIconUrl} />
        <span className="truncate font-medium" title={connection.guildName}>
          {connection.guildName}
        </span>
        {connection.status !== 'active' && (
          <Badge variant="destructive" className="shrink-0">
            {t('discord-broken', 'Broken')}
          </Badge>
        )}
      </span>
    </RecordTableInlineCell>
  );
};

const BotCell = ({ connection }: CellProps) => (
  <RecordTableInlineCell variant="muted">
    <span className="truncate" title={connection.botUsername}>
      {connection.botUsername}
    </span>
  </RecordTableInlineCell>
);

/** A status badge across its cell; with `onClick`, a click changes it, and `label` says how. */
const StatusCell = ({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick?: () => void;
  children: ReactNode;
}) => (
  <RecordTableInlineCell>
    {onClick ? (
      <RecordTableInlineCell.TextButton aria-label={label} title={label} onClick={onClick}>
        {children}
      </RecordTableInlineCell.TextButton>
    ) : (
      children
    )}
  </RecordTableInlineCell>
);

/** On, Off or Failed; a click turns them off, on, or tries again. */
const CommandsCell = ({ connection }: CellProps) => {
  const action = useCommandAction(connection);

  return (
    <StatusCell
      label={`${action.label}: ${connection.guildName}`}
      onClick={action.disabled ? undefined : () => void action.run()}
    >
      {action.busy ? <Spinner size="sm" /> : <CommandBadge connection={connection} />}
    </StatusCell>
  );
};

/** On, Off or Paused; a click opens member linking. */
const LinkingCell = ({ connection, onMemberLinking }: CellProps) => {
  const { t } = useTranslation('operation');

  return (
    <StatusCell
      label={t('discord-member-linking-of', 'Member linking for {{name}}', {
        name: connection.guildName,
      })}
      onClick={() => onMemberLinking(connection)}
    >
      <LinkingBadge connection={connection} />
    </StatusCell>
  );
};

const ConnectedCell = ({ connection }: CellProps) => {
  const createdAt = new Date(connection.createdAt).toISOString();

  return (
    <RelativeDateDisplay value={createdAt} render={<RecordTableInlineCell variant="muted" />}>
      <RelativeDateDisplay.Value value={createdAt} />
    </RelativeDateDisplay>
  );
};

/**
 * The Servers table's columns: the row menu first, then one line per value. Their widths add up
 * to less than the settings page is wide, so the table never scrolls sideways.
 */
export const useServerColumns = (
  row: ServerRowProps,
): RecordTableColumnDef<DiscordConnection>[] => {
  const { t } = useTranslation('operation');

  const column = (
    id: string,
    head: { label: string; icon: Icon },
    Cell: ComponentType<CellProps>,
    size: number,
  ): RecordTableColumnDef<DiscordConnection> => ({
    id,
    header: () => <RecordTable.InlineHead label={head.label} icon={head.icon} />,
    cell: ({ row: { original } }) => <Cell connection={original} {...row} />,
    size,
  });

  return [
    {
      id: 'more',
      header: () => null,
      cell: ({ row: { original } }) => <ActionsCell connection={original} {...row} />,
      size: 33,
    },
    column(
      'server',
      { label: t('discord-server', 'Server'), icon: IconBrandDiscord },
      ServerCell,
      230,
    ),
    column('bot', { label: t('discord-bot', 'Bot'), icon: IconRobot }, BotCell, 110),
    column(
      'commands',
      { label: t('discord-commands-head', 'Commands'), icon: IconSlash },
      CommandsCell,
      110,
    ),
    column(
      'linking',
      { label: t('discord-linking-head', 'Linking'), icon: IconUserCheck },
      LinkingCell,
      105,
    ),
    column(
      'connected',
      { label: t('discord-connected-at', 'Connected'), icon: IconCalendarPlus },
      ConnectedCell,
      120,
    ),
  ];
};
