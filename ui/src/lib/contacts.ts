import type { Client } from '@operation/api';
import { keepPreviousData, queryOptions, useQuery } from '@tanstack/react-query';
import { orpc } from '../orpc.ts';
import { core } from './core.ts';
import { STANDALONE } from './host.ts';

// Customers and companies live in core; a task keeps only their id. Inside
// erxes the member's own session reads them; standalone Operation reads
// what names them through its API (`contacts`), with the plugin's token.

export type ContactKind = 'customer' | 'company';

type Customer = Awaited<ReturnType<Client['contacts']['customers']>>[number];

type Company = Awaited<ReturnType<Client['contacts']['companies']>>[number];

type Lookup = { ids: string[] } | { search: string };

const coreInput = (lookup: Lookup) =>
  'ids' in lookup
    ? { ids: lookup.ids.join(','), limit: lookup.ids.length || 1 }
    : { limit: 30, ...(lookup.search ? { search: lookup.search } : {}) };

const lookupOf = (lookup: Lookup) =>
  'ids' in lookup ? { ids: lookup.ids } : lookup.search ? { search: lookup.search } : {};

const customerList = (lookup: Lookup) =>
  queryOptions({
    queryKey: STANDALONE
      ? orpc.contacts.customers.queryKey({ input: lookupOf(lookup) })
      : core.customers.list.queryKey({ input: coreInput(lookup) }),
    queryFn: async ({ signal }): Promise<Customer[]> =>
      STANDALONE
        ? orpc.contacts.customers.call(lookupOf(lookup), { signal })
        : (await core.customers.list.call(coreInput(lookup), { signal })).data,
  });

const companyList = (lookup: Lookup) =>
  queryOptions({
    queryKey: STANDALONE
      ? orpc.contacts.companies.queryKey({ input: lookupOf(lookup) })
      : core.companies.list.queryKey({ input: coreInput(lookup) }),
    queryFn: async ({ signal }): Promise<Company[]> =>
      STANDALONE
        ? orpc.contacts.companies.call(lookupOf(lookup), { signal })
        : (await core.companies.list.call(coreInput(lookup), { signal })).data,
  });

const customerName = (customer: Customer) =>
  [customer.firstName, customer.middleName, customer.lastName].filter(Boolean).join(' ') ||
  customer.primaryEmail ||
  customer.primaryPhone ||
  '';

const companyName = (company: Company) =>
  company.primaryName || company.primaryEmail || company.primaryPhone || '';

/** Where core shows the contact. */
const contactPath = (kind: ContactKind, id: string) =>
  `/contacts/${kind === 'customer' ? 'customers' : 'companies'}/${encodeURIComponent(id)}`;

/**
 * The contact's page in erxes: a path in web inside erxes, an address at
 * erxes from standalone Operation (null until the account names it).
 */
export const useContactHref = (kind: ContactKind, id: string) => {
  const account = useQuery({
    ...orpc.account.queryOptions(),
    enabled: STANDALONE,
    staleTime: Infinity,
  });

  if (!STANDALONE) return contactPath(kind, id);

  return account.data ? `${account.data.erxesUrl}${contactPath(kind, id)}` : null;
};

/**
 * The contacts of `kind` matching `search`, with the picked one first, as
 * `{ value, label }`. Inside erxes, a member without core's `contacts.view`
 * gets an error.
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
