import { useTranslation } from 'react-i18next';
import {
  type Health,
  HEALTH_LABELS,
  HEALTHS,
  isProjectStatus,
  PROJECT_STATUS_LABELS,
  PROJECT_STATUS_PICK_ORDER,
  type ProjectStatus,
} from '~/lib/projectStatus.ts';
import { Picker } from './Picker.tsx';
import type { Variant } from './pickers.tsx';
import { HealthDot, ProjectStatusIcon } from './projectIcons.tsx';

/** A project's six statuses, from backlog to cancelled. */
export const useProjectStatusOptions = () => {
  const { t } = useTranslation('operation');

  return PROJECT_STATUS_PICK_ORDER.map((status) => ({
    value: String(status),
    label: t(...PROJECT_STATUS_LABELS[status]),
    icon: <ProjectStatusIcon status={status} />,
  }));
};

/** A project's status: backlog, planned, in progress, paused, completed or cancelled. */
export const ProjectStatusPicker = ({
  value,
  onChange,
  ...rest
}: Variant & { value: ProjectStatus; onChange: (status: ProjectStatus) => void }) => {
  const { t } = useTranslation('operation');

  return (
    <Picker
      {...rest}
      label={t('status', 'Status')}
      value={String(value)}
      onChange={(next) => {
        const status = Number(next);

        if (next && isProjectStatus(status)) onChange(status);
      }}
      options={useProjectStatusOptions()}
    />
  );
};

export const useHealthOptions = () => {
  const { t } = useTranslation('operation');

  return HEALTHS.map((health) => ({
    value: health,
    label: t(...HEALTH_LABELS[health]),
    icon: <HealthDot health={health} />,
  }));
};

const isHealth = (value: string | null): value is Health =>
  HEALTHS.some((health) => health === value);

/** How a project is going, for an update. */
export const HealthPicker = ({
  value,
  onChange,
  ...rest
}: Variant & { value: Health; onChange: (health: Health) => void }) => {
  const { t } = useTranslation('operation');

  return (
    <Picker
      {...rest}
      label={t('health', 'Health')}
      value={value}
      onChange={(next) => {
        if (isHealth(next)) onChange(next);
      }}
      options={useHealthOptions()}
    />
  );
};
