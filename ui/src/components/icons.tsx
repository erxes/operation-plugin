import {
  IconAlertSquareFilled,
  IconAntennaBars1,
  IconAntennaBars3,
  IconAntennaBars4,
  IconAntennaBars5,
  IconCircleCheckFilled,
  IconCircleDashed,
  IconCircle,
  IconCircleHalf2,
  IconCircleXFilled,
  IconInbox,
} from '@tabler/icons-react';
import { cn } from 'erxes-ui';
import { STATUS_TYPES } from '~/lib/types.ts';

const STATUS_ICONS = {
  [STATUS_TYPES.backlog]: IconCircleDashed,
  [STATUS_TYPES.unstarted]: IconCircle,
  [STATUS_TYPES.started]: IconCircleHalf2,
  [STATUS_TYPES.completed]: IconCircleCheckFilled,
  [STATUS_TYPES.cancelled]: IconCircleXFilled,
  [STATUS_TYPES.triage]: IconInbox,
} as Record<number, typeof IconCircle>;

/** The shape says the status type, the colour is the status's own. */
export const StatusIcon = ({
  type,
  color,
  className,
}: {
  type: number;
  color?: string;
  className?: string;
}) => {
  const Icon = STATUS_ICONS[type] ?? IconCircle;

  const cssVariables: Record<`--${string}`, string> = {
    '--activity-color': color ?? 'currentColor',
  };

  return (
    <Icon
      className={cn('size-4 shrink-0 text-(--activity-color)', className)}
      style={cssVariables}
      aria-hidden
    />
  );
};

const PRIORITY_ICONS = [
  IconAntennaBars1,
  IconAlertSquareFilled,
  IconAntennaBars5,
  IconAntennaBars4,
  IconAntennaBars3,
];

export const PriorityIcon = ({ priority, className }: { priority: number; className?: string }) => {
  const Icon = PRIORITY_ICONS[priority] ?? IconAntennaBars1;

  return (
    <Icon
      className={cn(
        'size-4 shrink-0',
        priority === 1 ? 'text-destructive' : 'text-muted-foreground',
        className,
      )}
      aria-hidden
    />
  );
};
