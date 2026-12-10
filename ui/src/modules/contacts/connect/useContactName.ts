import { contactQueries } from '@erxes/core-contract/client';
import { useQuery } from '@tanstack/react-query';
import { companyTitle, customerTitle } from 'erxes-ui';
import type { ContactField } from './connectRecord.ts';

/** A customer's or company's name from core: undefined while it loads, '' when core has none. */
export const useContactName = (field: ContactField, id: string | null) => {
  const customer = useQuery({
    ...contactQueries.customer(id ?? ''),
    enabled: field === 'customerId' && Boolean(id),
  });

  const company = useQuery({
    ...contactQueries.company(id ?? ''),
    enabled: field === 'companyId' && Boolean(id),
  });

  if (field === 'customerId') {
    if (customer.data) return customerTitle(customer.data);

    return customer.isLoading ? undefined : '';
  }

  if (company.data) return companyTitle(company.data);

  return company.isLoading ? undefined : '';
};
