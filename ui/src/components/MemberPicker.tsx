import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { memberName, useMemberSearch, useMembers } from '../lib/members.ts';
import { orpc } from '../orpc.ts';
import { MemberAvatar } from './MemberAvatar.tsx';
import { MultiPicker, Picker } from './Picker.tsx';
import type { Variant } from './pickers.tsx';

/**
 * Members of the given teams, or anyone in the organisation found by
 * `search` when no team is given. `keepId` is looked up too, for its name.
 */
export const useMemberOptions = (teamIds: string[] | undefined, keepId?: string | null) => {
  const [search, setSearch] = useState('');
  const inTeams = Boolean(teamIds?.length);

  const teamMembers = useQuery({
    ...orpc.teams.members.queryOptions({ input: { teamIds: teamIds ?? [] } }),
    enabled: inTeams,
  });

  const byId = useMembers([...(teamMembers.data ?? []).map((row) => row.memberId), keepId]);
  const found = useMemberSearch(search);

  const members = inTeams
    ? (teamMembers.data ?? []).flatMap((row) => byId.get(row.memberId) ?? [])
    : (found.data ?? []);

  return {
    current: keepId ? byId.get(keepId) : undefined,
    onSearch: inTeams ? undefined : setSearch,
    loading: inTeams ? teamMembers.isPending : found.isFetching,
    options: members.map((member) => ({
      value: member.id,
      label: memberName(member),
      icon: <MemberAvatar member={member} />,
    })),
  };
};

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
  const { current, ...members } = useMemberOptions(teamIds, value);

  return (
    <Picker
      {...rest}
      {...members}
      label={label ?? t('assignee', 'Assignee')}
      value={value}
      onChange={onChange}
      none={none ?? t('unassigned', 'Unassigned')}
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
    />
  );
};

/**
 * Any number of people from the organisation, found by search; who is picked stays listed
 * while the search changes.
 */
export const MembersPicker = ({
  values,
  onChange,
  label,
  ...rest
}: Variant & {
  values: string[];
  onChange: (ids: string[]) => void;
  label: string;
}) => {
  const [search, setSearch] = useState('');
  const found = useMemberSearch(search);
  const picked = useMembers(values);

  const options = [
    ...values.flatMap((id) => picked.get(id) ?? []),
    ...(found.data ?? []).filter((member) => !values.includes(member.id)),
  ].map((member) => ({
    value: member.id,
    label: memberName(member),
    icon: <MemberAvatar member={member} />,
  }));

  return (
    <MultiPicker
      {...rest}
      label={label}
      placeholder={rest.placeholder ?? label}
      values={values}
      onChange={onChange}
      onSearch={setSearch}
      loading={found.isFetching}
      options={options}
    />
  );
};
