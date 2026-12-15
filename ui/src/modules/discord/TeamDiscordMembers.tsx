import {
  type Icon,
  IconBell,
  IconBrandDiscord,
  IconLinkOff,
  IconServer,
  IconUser,
} from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  Avatar,
  Badge,
  Button,
  Form,
  RecordTable,
  type RecordTableColumnDef,
  RecordTableInlineCell,
  Skeleton,
  toast,
  useConfirm,
} from 'erxes-ui';
import type { ComponentType } from 'react';
import { useTranslation } from 'react-i18next';
import { MemberLabel } from '~/components/MemberAvatar.tsx';
import { ErrorState } from '~/components/States.tsx';
import { type Member, memberName, useMembers } from '~/lib/members.ts';
import { useMutationHandlers } from '~/lib/mutations.ts';
import type { DiscordTeamMember } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';

/** In every server the team posts to, out of one, or not known (no server, or Discord failed). */
const InServer = ({ row }: { row: DiscordTeamMember }) => {
  const { t } = useTranslation('operation');

  if (!row.link) return <span className="text-muted-foreground">—</span>;

  if (row.inServer === null) {
    return <Badge variant="secondary">{t('discord-in-server-unknown', 'Unknown')}</Badge>;
  }

  return row.inServer ? (
    <Badge variant="success">{t('discord-in-server', 'In server')}</Badge>
  ) : (
    <Badge variant="warning">{t('discord-not-in-server', 'Not in server')}</Badge>
  );
};

const Account = ({ link }: { link: DiscordTeamMember['link'] }) => {
  const { t } = useTranslation('operation');

  if (!link) {
    return <span className="text-muted-foreground">{t('discord-not-linked', 'Not linked')}</span>;
  }

  return (
    <span className="flex min-w-0 items-center gap-2">
      <Avatar size="sm" className="size-5 shrink-0">
        {link.avatarUrl && <Avatar.Image src={link.avatarUrl} alt="" />}
        <Avatar.Fallback>{link.username.slice(0, 1).toUpperCase()}</Avatar.Fallback>
      </Avatar>
      <span className="truncate">@{link.username}</span>
    </span>
  );
};

/** Remind a member who has not linked an account, or unlink one who has. */
const MemberActions = ({
  row,
  member,
  linkingEnabled,
}: {
  row: DiscordTeamMember;
  member: Member | undefined;
  linkingEnabled: boolean;
}) => {
  const { t } = useTranslation('operation');
  const { confirm } = useConfirm();
  const handlers = useMutationHandlers([orpc.discord.key()]);
  const name = memberName(member) || t('this-member', 'this member');

  const remind = useMutation(
    orpc.discord.remindMember.mutationOptions({
      ...handlers,
      onSuccess: () =>
        toast({ title: t('discord-reminder-sent', 'Reminder sent to {{name}}', { name }) }),
    }),
  );

  const unlink = useMutation(orpc.discord.unlinkMember.mutationOptions(handlers));

  if (row.link) {
    return (
      <Button
        size="sm"
        variant="ghost"
        disabled={unlink.isPending}
        onClick={() =>
          void confirm({
            message: t(
              'discord-unlink-member-confirm',
              "Unlink {{name}}'s Discord account? Discord stops mentioning them.",
              { name },
            ),
          }).then(() => unlink.mutate({ userId: row.userId }))
        }
      >
        <IconLinkOff />
        {t('discord-unlink', 'Unlink')}
      </Button>
    );
  }

  if (!linkingEnabled) return null;

  return (
    <Button
      size="sm"
      variant="ghost"
      disabled={remind.isPending || remind.isSuccess}
      onClick={() => remind.mutate({ userId: row.userId })}
    >
      <IconBell />
      {t('discord-remind', 'Remind')}
    </Button>
  );
};

type CellProps = {
  row: DiscordTeamMember;
  member: Member | undefined;
  linkingEnabled: boolean;
};

const MemberCell = ({ row, member }: CellProps) => (
  <RecordTableInlineCell>
    <MemberLabel id={row.userId} member={member} />
  </RecordTableInlineCell>
);

const AccountCell = ({ row }: CellProps) => (
  <RecordTableInlineCell>
    <Account link={row.link} />
  </RecordTableInlineCell>
);

const ServerCell = ({ row }: CellProps) => (
  <RecordTableInlineCell>
    <InServer row={row} />
  </RecordTableInlineCell>
);

const ActionsCell = (props: CellProps) => (
  <RecordTableInlineCell>
    <MemberActions {...props} />
  </RecordTableInlineCell>
);

/** The members table's columns; Remind or Unlink sits last, at a fixed width. */
const useColumns = (
  members: Map<string, Member>,
  linkingEnabled: boolean,
): RecordTableColumnDef<DiscordTeamMember>[] => {
  const { t } = useTranslation('operation');

  const column = (
    id: string,
    head: { label: string; icon: Icon },
    Cell: ComponentType<CellProps>,
    size: number,
  ): RecordTableColumnDef<DiscordTeamMember> => ({
    id,
    header: () => <RecordTable.InlineHead label={head.label} icon={head.icon} />,
    cell: ({ row: { original } }) => (
      <Cell row={original} member={members.get(original.userId)} linkingEnabled={linkingEnabled} />
    ),
    size,
  });

  return [
    column('member', { label: t('member', 'Member'), icon: IconUser }, MemberCell, 210),
    column(
      'account',
      { label: t('discord-account', 'Discord account'), icon: IconBrandDiscord },
      AccountCell,
      200,
    ),
    column('server', { label: t('discord-server', 'Server'), icon: IconServer }, ServerCell, 130),
    {
      id: 'actions',
      header: () => <span className="sr-only">{t('actions', 'Actions')}</span>,
      cell: ({ row: { original } }) => (
        <ActionsCell
          row={original}
          member={members.get(original.userId)}
          linkingEnabled={linkingEnabled}
        />
      ),
      size: 100,
      enableResizing: false,
    },
  ];
};

const MembersTable = ({
  rows,
  linkingEnabled,
}: {
  rows: DiscordTeamMember[];
  linkingEnabled: boolean;
}) => {
  const members = useMembers(rows.map((row) => row.userId));

  return (
    <RecordTable.Provider
      columns={useColumns(members, linkingEnabled)}
      data={rows}
      tableId="operation_discord_team_members"
    >
      <RecordTable>
        <RecordTable.Header />
        <RecordTable.Body>
          <RecordTable.RowList />
        </RecordTable.Body>
      </RecordTable>
    </RecordTable.Provider>
  );
};

/** Team settings › Discord: each member's linked Discord account and whether they are in the servers. */
export const TeamDiscordMembers = ({ teamId }: { teamId: string }) => {
  const { t } = useTranslation('operation');
  const list = useQuery(orpc.discord.teamMembers.queryOptions({ input: { teamId } }));

  return (
    <Form.Section
      title={t('discord-team-members', 'Members on Discord')}
      description={t(
        'discord-team-members-hint',
        'Who linked a Discord account, and whether they are in the servers this team posts to. Cards mention linked members who are in the server.',
      )}
    >
      {list.error ? (
        <ErrorState error={list.error} retry={() => void list.refetch()} />
      ) : list.isPending ? (
        <Skeleton className="h-24 w-full" />
      ) : (
        <>
          {!list.data.linkingEnabled && (
            <p className="text-sm text-muted-foreground">
              {t(
                'discord-team-linking-off',
                'Member linking is off. Turn it on for a server in Settings › Discord › Servers.',
              )}
            </p>
          )}
          <MembersTable rows={list.data.members} linkingEnabled={list.data.linkingEnabled} />
        </>
      )}
    </Form.Section>
  );
};
