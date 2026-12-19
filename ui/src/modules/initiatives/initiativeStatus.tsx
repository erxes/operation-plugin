import { IconCircle, IconCircleCheckFilled, IconCircleHalf2 } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import type { Initiative } from '~/lib/types.ts';

export type InitiativeStatus = Initiative['status'];

/** Active first, as the API lists them. */
const INITIATIVE_STATUSES: InitiativeStatus[] = ['active', 'planned', 'completed'];

const LABELS: Record<InitiativeStatus, [key: string, english: string]> = {
  planned: ['initiative-planned', 'Planned'],
  active: ['initiative-active', 'Active'],
  completed: ['initiative-completed', 'Completed'],
};

const ICONS = {
  planned: IconCircle,
  active: IconCircleHalf2,
  completed: IconCircleCheckFilled,
} satisfies Record<InitiativeStatus, typeof IconCircle>;

/** Theme tokens, so the icons follow light and dark. */
const COLORS: Record<InitiativeStatus, string> = {
  planned: 'var(--color-muted-foreground)',
  active: 'var(--color-warning)',
  completed: 'var(--color-success)',
};

export const InitiativeStatusIcon = ({ status }: { status: InitiativeStatus }) => {
  const Icon = ICONS[status];
  const cssVariables: Record<`--${string}`, string> = { '--activity-color': COLORS[status] };

  return (
    <Icon className="size-4 shrink-0 text-(--activity-color)" style={cssVariables} aria-hidden />
  );
};

export const useInitiativeStatusOptions = () => {
  const { t } = useTranslation('operation');

  return INITIATIVE_STATUSES.map((status) => ({
    value: status,
    label: t(...LABELS[status]),
    icon: <InitiativeStatusIcon status={status} />,
  }));
};

export const isInitiativeStatus = (value: string | null): value is InitiativeStatus =>
  INITIATIVE_STATUSES.some((status) => status === value);
