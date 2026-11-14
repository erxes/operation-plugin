import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { memberName, useMemberSearch, useMembers } from '../lib/members.ts';
import { orpc } from '../orpc.ts';
import { MemberAvatar } from './MemberAvatar.tsx';
import { Picker } from './Picker.tsx';
import type { Variant } from './pickers.tsx';

/**
 * A team member of the given teams, or anyone in the organisation when no
 * team is given (project leads, team settings).
 */
export const MemberPicker = ({
  teamIds,
  value,
  onChange,
  label,
  none,
  ...rest
}: Variant & {
  teamIds?: string[];
  value: string | null | undefined;
  onChange: (id: string | null) => void;
  label?: string;
  none?: string;
}) => {
  const { t } = useTranslation('operation');
  const [search, setSearch] = useState('');
  const inTeams = Boolean(teamIds?.length);

  const teamMembers = useQuery({
    ...orpc.teams.members.queryOptions({ input: { teamIds: teamIds ?? [] } }),
    enabled: inTeams,
  });

  const byId = useMembers([...(teamMembers.data ?? []).map((row) => row.memberId), value]);
  const found = useMemberSearch(search);

  const members = inTeams
    ? (teamMembers.data ?? []).flatMap((row) => byId.get(row.memberId) ?? [])
    : (found.data ?? []);

  const current = value ? byId.get(value) : undefined;

  return (
    <Picker
      {...rest}
      label={label ?? t('assignee', 'Assignee')}
      value={value}
      onChange={onChange}
      none={none ?? t('unassigned', 'Unassigned')}
      onSearch={inTeams ? undefined : setSearch}
      loading={inTeams ? teamMembers.isPending : found.isFetching}
      display={
        rest.display ??
        (current ? (
          <>
            <MemberAvatar member={current} />
            <span className={rest.iconOnly ? 'sr-only' : 'truncate'}>{memberName(current)}</span>
          </>
        ) : rest.iconOnly ? (
          <MemberAvatar member={undefined} />
        ) : undefined)
      }
      options={members.map((member) => ({
        value: member.id,
        label: memberName(member),
        icon: <MemberAvatar member={member} />,
      }))}
    />
  );
};
