import { IconUserMinus } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Button, Form, Skeleton, toast, useConfirm } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { MemberAvatar } from '~/components/MemberAvatar.tsx';
import { useMe } from '~/lib/me.ts';
import { memberName, useMemberLookup } from '~/lib/members.ts';
import { useMutationHandlers } from '~/lib/mutations.ts';
import type { Team } from '~/lib/types.ts';
import { orpc } from '~/orpc.ts';
import { AddMembers } from './AddMembers.tsx';

/** Who is in the team. Only members are assigned its tasks and see it in their sidebar. */
export const TeamMembersSection = ({ team }: { team: Team & { memberIds: string[] } }) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const { confirm } = useConfirm();
  const { byId: members, loading } = useMemberLookup(team.memberIds);
  const keys = [orpc.teams.key()];

  const remove = useMutation(
    orpc.teams.removeMember.mutationOptions(
      useMutationHandlers(keys, () => toast({ title: t('member-removed', 'Member removed') })),
    ),
  );

  const canManage = me.can('team.members');

  return (
    <Form.Section
      title={
        team.memberIds.length === 1
          ? t('member-count', '1 member')
          : t('members-count', '{{count}} members', { count: team.memberIds.length })
      }
      description={t(
        'team-members-hint',
        'Only members are assigned its tasks and see the team in their sidebar.',
      )}
    >
      {canManage && <AddMembers teamId={team.id} memberIds={team.memberIds} />}
      <ul className="divide-y rounded-lg border">
        {team.memberIds.map((id) => {
          const member = members.get(id);

          return (
            <li key={id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
              {!member && loading ? (
                <Skeleton radius="circle" className="size-7 shrink-0" />
              ) : (
                <MemberAvatar member={member} size="md" />
              )}
              <span className="min-w-0 flex-1">
                {!member && loading ? (
                  <Skeleton className="h-4 w-32" />
                ) : (
                  <span className="block truncate font-medium">
                    {memberName(member) || t('unknown-member', 'Former member')}
                  </span>
                )}
                {member?.fullName && (
                  <span className="block truncate text-xs text-muted-foreground">
                    {member.email}
                  </span>
                )}
              </span>
              {canManage && (
                <Button
                  variant="ghost"
                  size="icon"
                  disabled={!member && loading}
                  aria-label={t('remove-member', 'Remove {{name}}', { name: memberName(member) })}
                  onClick={() =>
                    void confirm({
                      message: t(
                        'remove-member-confirm',
                        'Remove {{name}} from {{team}}? Their tasks stay assigned to them.',
                        { name: memberName(member) || id, team: team.name },
                      ),
                    }).then(() => remove.mutate({ id: team.id, memberId: id }))
                  }
                >
                  <IconUserMinus className="size-4" />
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </Form.Section>
  );
};
