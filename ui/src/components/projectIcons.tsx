import {
  IconCircle,
  IconCircleCheckFilled,
  IconCircleDashed,
  IconCircleFilled,
  IconCircleHalf2,
  IconCircleXFilled,
  IconPlayerPauseFilled,
} from '@tabler/icons-react';
import { cn } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import {
  type Health,
  HEALTH_COLORS,
  HEALTH_LABELS,
  PROJECT_STATUS_COLORS,
  PROJECT_STATUSES,
  type ProjectStatus,
} from '~/lib/projectStatus.ts';

const ICONS: Record<ProjectStatus, typeof IconCircle> = {
  [PROJECT_STATUSES.backlog]: IconCircleDashed,
  [PROJECT_STATUSES.planned]: IconCircle,
  [PROJECT_STATUSES.started]: IconCircleHalf2,
  [PROJECT_STATUSES.paused]: IconPlayerPauseFilled,
  [PROJECT_STATUSES.completed]: IconCircleCheckFilled,
  [PROJECT_STATUSES.cancelled]: IconCircleXFilled,
};

/** A project's status: its own shape and colour. */
export const ProjectStatusIcon = ({
  status,
  className,
}: {
  status: ProjectStatus;
  className?: string;
}) => {
  const Icon = ICONS[status];

  const cssVariables: Record<`--${string}`, string> = {
    '--activity-color': PROJECT_STATUS_COLORS[status],
  };

  return (
    <Icon
      className={cn('size-4 shrink-0 text-(--activity-color)', className)}
      style={cssVariables}
      aria-hidden
    />
  );
};

/** How a project is going, as a coloured dot. */
export const HealthDot = ({ health }: { health: Health }) => {
  const cssVariables: Record<`--${string}`, string> = {
    '--activity-color': HEALTH_COLORS[health],
  };

  return (
    <IconCircleFilled
      className="size-2.5 shrink-0 text-(--activity-color)"
      style={cssVariables}
      aria-hidden
    />
  );
};

/** How a project is going: a coloured dot, with its words when `label`. */
export const HealthMark = ({
  health,
  label,
  className,
}: {
  health: Health;
  label?: boolean;
  className?: string;
}) => {
  const { t } = useTranslation('operation');
  const words = t(...HEALTH_LABELS[health]);

  return (
    <span
      className={cn('inline-flex shrink-0 items-center gap-1 text-xs', className)}
      title={label ? undefined : words}
    >
      <HealthDot health={health} />
      {label ? words : <span className="sr-only">{words}</span>}
    </span>
  );
};
