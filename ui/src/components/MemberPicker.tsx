import { memberQueries } from '@erxes/core-contract/client';
import { IconPencil } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { MemberLink, useMeId, useOpenRecord } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { meFirst, memberName, useMemberSearch, useMembers } from '~/lib/members.ts';
import { orpc } from '~/orpc.ts';
import { MemberAvatar } from './MemberAvatar.tsx';
import { MultiPicker, Picker } from './Picker.tsx';
import type { Variant } from './pickers.tsx';

/**
 * Members of the given teams, or anyone in the organisation found by
 * `search` when no team is given. `keepId` is looked up too, for its name.
 */
export const useTeamMemberOptions = (teamIds: string[] | undefined, keepId?: string | null) => {
  const [search, setSearch] = useState('');
  const inTeams = Boolean(teamIds?.length);

  const teamMembers = useQuery({
    ...orpc.teams.members.queryOptions({ input: { teamIds: teamIds ?? [] } }),
    enabled: inTeams,
  });

  const byId = useMembers([...(teamMembers.data ?? []).map((row) => row.memberId), keepId]);
  const found = useMemberSearch(search);
  const meId = useMeId(memberQueries);

  const members = meFirst(
    inTeams
      ? (teamMembers.data ?? []).flatMap((row) => byId.get(row.memberId) ?? [])
      : (found.data ?? []),
    meId,
  );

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
  const { current, ...members } = useTeamMemberOptions(teamIds, value);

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
            {/* The trigger's name says who; the initials only repeat it. */}
            <span aria-hidden="true" className="inline-flex">
              <MemberAvatar member={current} />
            </span>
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
 * One person in a panel row, as core draws its owner field: a chip that opens them in core's
 * side panel, then a button that shows on hover to change them. Outside erxes, or with nobody
 * picked, only the picker.
 */
export const MemberField = ({
  value,
  onChange,
  disabled,
  label,
  none,
}: {
  value: string | null | undefined;
  onChange: (id: string | null) => void;
  disabled: boolean;
  label: string;
  none: string;
}) => {
  const { canOpen } = useOpenRecord();

  if (!canOpen || !value) {
    return (
      <MemberPicker
        variant="cell"
        disabled={disabled}
        label={label}
        none={none}
        value={value}
        onChange={onChange}
      />
    );
  }

  return (
    <div className="group/member flex min-h-8 min-w-0 items-center gap-1 px-1">
      <div className="flex min-w-0 overflow-hidden">
        <MemberLink memberId={value} members={memberQueries} />
      </div>
      {!disabled && (
        <MemberPicker
          variant="ghost"
          iconOnly
          // w-auto: the trigger is full width, which squeezed the chip beside it to nothing.
          className="w-auto shrink-0 opacity-0 group-hover/member:opacity-100 focus-visible:opacity-100 data-popup-open:opacity-100"
          label={label}
          none={none}
          value={value}
          onChange={onChange}
          display={<IconPencil className="size-4 text-muted-foreground" aria-hidden="true" />}
        />
      )}
    </div>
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
  const meId = useMeId(memberQueries);

  const options = [
    ...values.flatMap((id) => picked.get(id) ?? []),
    ...meFirst(found.data ?? [], meId).filter((member) => !values.includes(member.id)),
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
