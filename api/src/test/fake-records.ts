import type { Express, Request, Response } from 'express';
import { z } from 'zod';

// Core's users, customers and companies lists for the fake core: what
// standalone Operation reads with its own token.

/** A customer, company or team member in core, with what names it. */
export interface FakeContact {
  id: string;
  orgId: string;
  name: string;
  email: string;
}

/** What the fake core keeps that the lists answer from. */
export interface RecordStore {
  members: Map<string, { userId: string; orgId: string; name?: string }>;
  customers: Map<string, FakeContact>;
  companies: Map<string, FakeContact>;
  /** Scopes an owner has not approved yet, per organisation. */
  ungranted: Map<string, Set<string>>;
}

/** The organisation a plugin token is for: the fake issues `plugin.<org>`. */
export const orgOfToken = (req: Request) =>
  req.get('authorization')?.replace('Bearer plugin.', '') ?? '';

const ListQuery = z.object({
  ids: z.string().optional(),
  search: z.string().optional(),
  limit: z.coerce.number().int().default(20),
});

/** Core's list answer: the rows of the token's organisation that match, by ids or search. */
const listed = <T>(req: Request, rows: Iterable<FakeContact>, answer: (row: FakeContact) => T) => {
  const query = ListQuery.parse(req.query);
  const ids = query.ids?.split(',');
  const org = orgOfToken(req);

  const data = [...rows]
    .filter((row) => row.orgId === org)
    .filter((row) => (ids ? ids.includes(row.id) : row.name.includes(query.search ?? '')))
    .slice(0, query.limit)
    .map(answer);

  return {
    data,
    pageInfo: { hasNextPage: false, hasPreviousPage: false },
    totalCount: data.length,
  };
};

/** Refuses a list the organisation's owner hasn't granted Operation the scope for. */
const granted = (store: RecordStore, req: Request, res: Response, scope: string) => {
  if (!store.ungranted.get(orgOfToken(req))?.has(scope)) return true;

  res.status(403).json({
    defined: true,
    code: 'FORBIDDEN',
    status: 403,
    message: `operation needs the ${scope} scope`,
  });

  return false;
};

/** `users.list`, `customers.list` and `companies.list`, answered from the store. */
export const recordRoutes = (app: Express, store: RecordStore) => {
  app.get('/core/v1/users', (req, res) => {
    if (!granted(store, req, res, 'users:read')) return;

    const people = [...store.members.values()].map((member) => ({
      id: member.userId,
      orgId: member.orgId,
      name: member.name ?? member.userId,
      email: `${member.userId}@example.com`,
    }));

    res.json(
      listed(req, people, (row) => ({
        id: row.id,
        email: row.email,
        username: null,
        fullName: row.name,
        avatarUrl: null,
        status: 'active',
        role: 'member',
        phone: '+976 9911 0000',
      })),
    );
  });

  app.get('/core/v1/customers', (req, res) => {
    if (!granted(store, req, res, 'customers:read')) return;

    res.json(
      listed(req, store.customers.values(), (row) => ({
        id: row.id,
        firstName: row.name,
        middleName: null,
        lastName: null,
        primaryEmail: row.email,
        primaryPhone: null,
        description: 'Private notes about this customer',
      })),
    );
  });

  app.get('/core/v1/companies', (req, res) => {
    if (!granted(store, req, res, 'customers:read')) return;

    res.json(
      listed(req, store.companies.values(), (row) => ({
        id: row.id,
        primaryName: row.name,
        primaryEmail: row.email,
        primaryPhone: null,
        website: 'https://private.example',
      })),
    );
  });
};
