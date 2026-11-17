import { IconUserCircle } from '@tabler/icons-react';
import { Avatar, cn, Tooltip } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { type Member, memberName } from '~/lib/members.ts';

const initials = (name: string) =>
  name
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');

// erxes-ui's small avatars (12 and 14px) are too small to read initials.
const SIZES = { sm: 'size-5', md: 'size-7 text-xs' } as const;

export const MemberAvatar = ({
  member,
  pending = false,
  size = 'sm',
  className,
}: {
  member: Member | undefined;
  /** A member whose name is still loading: a blank avatar, not "Unassigned". */
  pending?: boolean;
  size?: keyof typeof SIZES;
  className?: string;
}) => {
  const { t } = useTranslation('operation');

  if (!member) {
    return (
      <IconUserCircle
        className={cn(SIZES[size], 'shrink-0 text-muted-foreground', className)}
        aria-hidden={pending}
        aria-label={pending ? undefined : t('unassigned', 'Unassigned')}
      />
    );
  }

  const name = memberName(member);

  return (
    <span className={cn('inline-flex shrink-0', className)}>
      <Tooltip.Provider>
        <Tooltip>
          <Tooltip.Trigger
            render={
              <Avatar
                size={size === 'sm' ? 'sm' : 'default'}
                className={size === 'sm' ? 'size-5 shrink-0' : 'size-7 shrink-0'}
              />
            }
          >
            {member.avatarUrl && <Avatar.Image src={member.avatarUrl} alt="" />}
            <Avatar.Fallback>{initials(name)}</Avatar.Fallback>
          </Tooltip.Trigger>
          <Tooltip.Content>{name}</Tooltip.Content>
        </Tooltip>
      </Tooltip.Provider>
    </span>
  );
};

/**
 * Avatar and name, inline. Without an `id` it is "Unassigned"; with one whose `member` hasn't
 * loaded yet it is "…".
 */
export const MemberLabel = ({
  id,
  member,
}: {
  id: string | null | undefined;
  member: Member | undefined;
}) => {
  const { t } = useTranslation('operation');
  const pending = Boolean(id) && !member;

  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      {/* The name beside it says who: the avatar's initials would be read twice. */}
      <span aria-hidden="true" className="inline-flex">
        <MemberAvatar member={member} pending={pending} />
      </span>
      <span className="truncate">
        {member ? memberName(member) : pending ? '…' : t('unassigned', 'Unassigned')}
      </span>
    </span>
  );
};
