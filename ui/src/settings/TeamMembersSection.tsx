import { IconUserMinus } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Button, useConfirm } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { MemberAvatar } from '../components/MemberAvatar.tsx';
import { MemberPicker } from '../components/MemberPicker.tsx';
import { useMe } from '../lib/me.ts';
import { memberName, useMembers } from '../lib/members.ts';
import { useMutationHandlers } from '../lib/mutations.ts';
import type { Team } from '../lib/types.ts';
import { orpc } from '../orpc.ts';

/** Who is in the team. Only members are assigned its tasks and see it in their sidebar. */
export const TeamMembersSection = ({ team }: { team: Team & { memberIds: string[] } }) => {
  const { t } = useTranslation('operation');
  const me = useMe();
  const { confirm } = useConfirm();
  const members = useMembers(team.memberIds);
  const keys = [orpc.teams.key()];
  const add = useMutation(orpc.teams.addMembers.mutationOptions(useMutationHandlers(keys)));
  const remove = useMutation(orpc.teams.removeMember.mutationOptions(useMutationHandlers(keys)));
  const canManage = me.can('team.members');

  return (
    <section aria-labelledby="team-members" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="team-members" className="text-sm font-semibold">
          {t('members-count', '{{count}} members', { count: team.memberIds.length })}
        </h2>
        {canManage && (
          <MemberPicker
            variant="outline"
            className="w-56"
            label={t('add-member', 'Add member')}
            none={t('add-member', 'Add member')}
            value={null}
            onChange={(memberId) =>
              memberId &&
              !team.memberIds.includes(memberId) &&
              add.mutate({ id: team.id, memberIds: [memberId] })
            }
          />
        )}
      </div>
      <ul className="divide-y rounded-lg border">
        {team.memberIds.map((id) => {
          const member = members.get(id);

          return (
            <li key={id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
              <MemberAvatar member={member} size="md" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">
                  {memberName(member) || t('unknown-member', 'Former member')}
                </span>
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
    </section>
  );
};
