import { IconUserPlus } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Button, toast } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MemberAvatar } from '../components/MemberAvatar.tsx';
import { MultiPicker } from '../components/Picker.tsx';
import { memberName, useMemberSearch, useMembers } from '../lib/members.ts';
import { useMutationHandlers } from '../lib/mutations.ts';
import { orpc } from '../orpc.ts';

/** Pick any number of people from the organisation, then add them together. */
export const AddMembers = ({ teamId, memberIds }: { teamId: string; memberIds: string[] }) => {
  const { t } = useTranslation('operation');
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const found = useMemberSearch(search);
  const pickedMembers = useMembers(picked);

  const add = useMutation(
    orpc.teams.addMembers.mutationOptions(
      useMutationHandlers([orpc.teams.key()], () => {
        toast({
          title:
            picked.length === 1
              ? t('member-added', 'Member added')
              : t('members-added', '{{count}} members added', { count: picked.length }),
        });
        setPicked([]);
      }),
    ),
  );

  // Who is picked stays listed while the search changes; members already in are left out.
  const options = [
    ...picked.flatMap((id) => pickedMembers.get(id) ?? []),
    ...(found.data ?? []).filter((member) => !picked.includes(member.id)),
  ]
    .filter((member) => !memberIds.includes(member.id))
    .map((member) => ({
      value: member.id,
      label: memberName(member),
      icon: <MemberAvatar member={member} />,
    }));

  return (
    <div className="flex flex-wrap items-center gap-2">
      <MultiPicker
        variant="outline"
        className="w-56"
        label={t('pick-members', 'Pick members to add')}
        placeholder={t('pick-members', 'Pick members to add')}
        values={picked}
        onChange={setPicked}
        onSearch={setSearch}
        loading={found.isFetching}
        options={options}
        empty={
          search
            ? t('no-matching-members', 'No one by that name outside this team')
            : t('everyone-in-team', 'Everyone in the organisation is in this team')
        }
        display={
          picked.length ? (
            <span className="truncate">
              {t('members-picked', '{{count}} picked', { count: picked.length })}
            </span>
          ) : undefined
        }
      />
      <Button
        disabled={!picked.length || add.isPending}
        onClick={() => add.mutate({ id: teamId, memberIds: picked })}
      >
        <IconUserPlus />
        {picked.length
          ? t('add-members-count', 'Add {{count}}', { count: picked.length })
          : t('add-members', 'Add')}
      </Button>
    </div>
  );
};
