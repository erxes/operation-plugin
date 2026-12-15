import {
  type Icon,
  IconBrandDiscord,
  IconHash,
  IconPencil,
  IconTrash,
  IconUsersGroup,
} from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import {
  Badge,
  DropdownMenu,
  RecordTable,
  type RecordTableColumnDef,
  RecordTableInlineCell,
  useConfirm,
} from 'erxes-ui';
import type { ComponentType } from 'react';
import { useTranslation } from 'react-i18next';
import { useMutationHandlers } from '~/lib/mutations.ts';
import type { DiscordCustomerChannel } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';

/** How a channel's row names its server and team, and opens it to edit. */
export type CustomerChannelRowProps = {
  serverName: (connectionId: string) => string;
  teamName: (teamId: string) => string;
  onEdit: (channel: DiscordCustomerChannel) => void;
};

type CellProps = CustomerChannelRowProps & { channel: DiscordCustomerChannel };

/** A channel's menu: edit it, or unlink it from its company. */
const ActionsCell = ({ channel, onEdit }: CellProps) => {
  const { t } = useTranslation('operation');
  const { confirm } = useConfirm();

  const remove = useMutation(
    orpc.discord.removeCustomerChannel.mutationOptions(useMutationHandlers([orpc.discord.key()])),
  );

  return (
    <DropdownMenu>
      <DropdownMenu.Trigger
        render={
          <RecordTable.MoreButton
            aria-label={t('discord-channel-actions', 'Actions for #{{channel}}', {
              channel: channel.channelName,
            })}
          />
        }
      />
      <DropdownMenu.Content align="start" className="w-40">
        <DropdownMenu.Item onClick={() => onEdit(channel)}>
          <IconPencil className="size-4" />
          {t('edit', 'Edit')}
        </DropdownMenu.Item>
        <DropdownMenu.Item
          variant="destructive"
          disabled={remove.isPending}
          onClick={() =>
            void confirm({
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
            }).then(() => remove.mutate({ id: channel.id }))
          }
        >
          <IconTrash className="size-4" />
          {t('discord-unlink', 'Unlink')}
        </DropdownMenu.Item>
      </DropdownMenu.Content>
    </DropdownMenu>
  );
};

const ServerCell = ({ channel, serverName }: CellProps) => (
  <RecordTableInlineCell variant="muted">
    <span className="truncate">{serverName(channel.connectionId)}</span>
  </RecordTableInlineCell>
);

/** The channel's name, and Can't post when its last post failed; why shows above the table. */
const ChannelCell = ({ channel }: CellProps) => {
  const { t } = useTranslation('operation');

  return (
    <RecordTableInlineCell>
      <span className="flex min-w-0 items-center gap-2">
        <span className="truncate font-medium">#{channel.channelName}</span>
        {channel.lastError && (
          <Badge variant="destructive" className="shrink-0">
            {t('discord-cant-post', 'Can’t post')}
          </Badge>
        )}
      </span>
    </RecordTableInlineCell>
  );
};

const TeamCell = ({ channel, teamName }: CellProps) => (
  <RecordTableInlineCell>
    <span className="truncate">{teamName(channel.teamId)}</span>
  </RecordTableInlineCell>
);

/** A company's channel table's columns: the row menu first, then one line per value. */
export const useCustomerChannelColumns = (
  row: CustomerChannelRowProps,
): RecordTableColumnDef<DiscordCustomerChannel>[] => {
  const { t } = useTranslation('operation');

  const column = (
    id: string,
    head: { label: string; icon: Icon },
    Cell: ComponentType<CellProps>,
    size: number,
  ): RecordTableColumnDef<DiscordCustomerChannel> => ({
    id,
    header: () => <RecordTable.InlineHead label={head.label} icon={head.icon} />,
    cell: ({ row: { original } }) => <Cell channel={original} {...row} />,
    size,
  });

  return [
    {
      id: 'more',
      header: () => null,
      cell: ({ row: { original } }) => <ActionsCell channel={original} {...row} />,
      size: 33,
    },
    column(
      'server',
      { label: t('discord-server', 'Server'), icon: IconBrandDiscord },
      ServerCell,
      200,
    ),
    column('channel', { label: t('discord-channel', 'Channel'), icon: IconHash }, ChannelCell, 280),
    column(
      'team',
      { label: t('discord-reports-go-to', 'Reports go to'), icon: IconUsersGroup },
      TeamCell,
      180,
    ),
  ];
};
