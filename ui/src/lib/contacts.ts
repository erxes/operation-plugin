import { orpc as core } from '@erxes/core-contract/client';
import { keepPreviousData, queryOptions, useQuery } from '@tanstack/react-query';

// Customers and companies live in core; a task keeps only their id, and the member's own
// session reads them.

export type ContactKind = 'customer' | 'company';

type Lookup = { ids: string[] } | { search: string };

const coreInput = (lookup: Lookup) =>
  'ids' in lookup
    ? { ids: lookup.ids.join(','), limit: lookup.ids.length || 1 }
    : { limit: 30, ...(lookup.search ? { search: lookup.search } : {}) };

const customerList = (lookup: Lookup) =>
  queryOptions({
    ...core.customers.list.queryOptions({ input: coreInput(lookup) }),
    select: (page) => page.data,
  });

const companyList = (lookup: Lookup) =>
  queryOptions({
    ...core.companies.list.queryOptions({ input: coreInput(lookup) }),
    select: (page) => page.data,
  });

type Customer = Awaited<ReturnType<typeof core.customers.list.call>>['data'][number];

type Company = Awaited<ReturnType<typeof core.companies.list.call>>['data'][number];

const customerName = (customer: Customer) =>
  [customer.firstName, customer.middleName, customer.lastName].filter(Boolean).join(' ') ||
  customer.primaryEmail ||
  customer.primaryPhone ||
  '';

const companyName = (company: Company) =>
  company.primaryName || company.primaryEmail || company.primaryPhone || '';

/**
 * The contacts of `kind` matching `search`, with the picked one first, as `{ value, label }`.
 * A member without core's `contacts.view` gets an error.
 */
export const useContactOptions = (kind: ContactKind, search: string, pickedId: string | null) => {
  const options = { staleTime: 60_000, placeholderData: keepPreviousData };
  const picked = { ids: pickedId ? [pickedId] : [] };

  const customers = useQuery({
    ...customerList({ search }),
    ...options,
    enabled: kind === 'customer',
  });

  const companies = useQuery({
    ...companyList({ search }),
    ...options,
    enabled: kind === 'company',
  });

  const pickedCustomer = useQuery({
    ...customerList(picked),
    enabled: kind === 'customer' && Boolean(pickedId),
    staleTime: 5 * 60_000,
  });

  const pickedCompany = useQuery({
    ...companyList(picked),
    enabled: kind === 'company' && Boolean(pickedId),
    staleTime: 5 * 60_000,
  });

  const rows =
    kind === 'customer'
      ? [...(pickedCustomer.data ?? []), ...(customers.data ?? [])].map((row) => ({
          value: row.id,
          label: customerName(row),
        }))
      : [...(pickedCompany.data ?? []), ...(companies.data ?? [])].map((row) => ({
          value: row.id,
          label: companyName(row),
        }));

  const query = kind === 'customer' ? customers : companies;

  return {
    options: rows.filter(
      (row, index) => rows.findIndex((each) => each.value === row.value) === index,
    ),
    loading: query.isFetching,
    error: query.error,
  };
};
