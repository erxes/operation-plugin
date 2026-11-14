import { IconUserCircle } from '@tabler/icons-react';
import { Avatar, cn, Tooltip } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { type Member, memberName } from '../lib/members.ts';

const initials = (name: string) =>
  name
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');

export const MemberAvatar = ({
  member,
  size = 'sm',
  className,
}: {
  member: Member | undefined;
  size?: 'xs' | 'sm' | 'default';
  className?: string;
}) => {
  const { t } = useTranslation('operation');

  if (!member) {
    return (
      <IconUserCircle
        className={cn('size-5 shrink-0 text-muted-foreground', className)}
        aria-label={t('unassigned', 'Unassigned')}
      />
    );
  }

  const name = memberName(member);

  return (
    <Tooltip.Provider>
      <Tooltip>
        <Tooltip.Trigger asChild>
          <Avatar size={size} className={className}>
            {member.avatarUrl && <Avatar.Image src={member.avatarUrl} alt="" />}
            <Avatar.Fallback>{initials(name)}</Avatar.Fallback>
          </Avatar>
        </Tooltip.Trigger>
        <Tooltip.Content>{name}</Tooltip.Content>
      </Tooltip>
    </Tooltip.Provider>
  );
};

/** Avatar and name, inline. */
export const MemberLabel = ({ member }: { member: Member | undefined }) => {
  const { t } = useTranslation('operation');

  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <MemberAvatar member={member} size="xs" />
      <span className="truncate">
        {member ? memberName(member) : t('unassigned', 'Unassigned')}
      </span>
    </span>
  );
};
