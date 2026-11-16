import { IconBuilding, IconUserCircle } from '@tabler/icons-react';
import type { TListFilterField } from 'erxes-ui';
import { useTranslation } from 'react-i18next';

/**
 * A list bar's Customer and Company fields, searched in core's contacts
 * (`contacts={contactSearchQueries}` on `ListFilter`). The API compares their ids.
 */
export const useContactFields = (): TListFilterField[] => {
  const { t } = useTranslation('operation');

  return [
    {
      path: 'subject.customerId',
      label: t('customer', 'Customer'),
      type: 'customer',
      icon: IconUserCircle,
    },
    {
      path: 'subject.companyId',
      label: t('company', 'Company'),
      type: 'company',
      icon: IconBuilding,
    },
  ];
};
