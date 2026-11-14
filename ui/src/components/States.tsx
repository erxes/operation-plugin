import { IconAlertTriangle } from '@tabler/icons-react';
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
