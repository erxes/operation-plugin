import { IconAlertTriangle, IconLock } from '@tabler/icons-react';
import { Button, Empty, Spinner } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

export const Loading = () => (
  <div className="flex flex-1 items-center justify-center p-8">
    <Spinner />
  </div>
);

export const ErrorState = ({ error, retry }: { error: Error; retry?: () => void }) => {
  const { t } = useTranslation('operation');

  return (
    <Empty className="flex-1">
      <Empty.Header>
        <Empty.Media variant="icon">
          <IconAlertTriangle className="text-destructive" />
        </Empty.Media>
        <Empty.Title>{t('load-failed', 'This did not load')}</Empty.Title>
        <Empty.Description>{error.message}</Empty.Description>
      </Empty.Header>
      {retry && (
        <Empty.Content>
          <Button variant="outline" onClick={retry}>
            {t('retry', 'Try again')}
          </Button>
        </Empty.Content>
      )}
    </Empty>
  );
};

/** A part of a list that did not load, as one row: what went wrong and Try again. */
export const RowError = ({ error, retry }: { error: Error; retry: () => void }) => {
  const { t } = useTranslation('operation');

  return (
    <div role="alert" className="flex items-center gap-2 px-3 py-2 text-sm">
      <IconAlertTriangle className="size-4 shrink-0 text-destructive" />
      <span className="min-w-0 flex-1 truncate">
        {t('load-failed', 'This did not load')}: {error.message}
      </span>
      <Button variant="outline" size="sm" onClick={retry}>
        {t('retry', 'Try again')}
      </Button>
    </div>
  );
};

export const EmptyState = ({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}) => (
  <Empty className="flex-1">
    <Empty.Header>
      <Empty.Media variant="icon">{icon}</Empty.Media>
      <Empty.Title>{title}</Empty.Title>
      {description && <Empty.Description>{description}</Empty.Description>}
    </Empty.Header>
    {action && <Empty.Content>{action}</Empty.Content>}
  </Empty>
);

/** Operation closed for this member: off the plan, or no Operation role. */
export const Closed = ({ offPlan = false, action }: { offPlan?: boolean; action?: ReactNode }) => {
  const { t } = useTranslation('operation');

  return (
    <EmptyState
      icon={<IconLock />}
      title={
        offPlan
          ? t('operation-off', 'Operation is not in your plan')
          : t('no-operation-role', 'You have no Operation role')
      }
      description={
        offPlan
          ? t('operation-off-hint', 'Your organisation turned Operation off. Its data is kept.')
          : t('no-operation-role-hint', 'Ask an owner in erxes to give you an Operation role.')
      }
      action={action}
    />
  );
};
