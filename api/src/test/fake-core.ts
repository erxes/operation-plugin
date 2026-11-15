import { createHash, randomBytes } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import express, { type Express, type Response } from 'express';
import { exportJWK, generateKeyPair, jwtVerify, SignJWT } from 'jose';
import { z } from 'zod';
import { type FakeContact, orgOfToken, recordRoutes } from './fake-records.ts';

/** A team member core would sign in. */
export interface FakeMember {
  userId: string;
  orgId: string;
  role?: string;
  /** Operation actions their role grants, as core puts them in the token. */
  permissions?: string[];
  name?: string;
}

type Plan = { tier: 'free' | 'plus' | 'pro' | null; access: string } | 'NOT_IN_PLAN';

/** What core keeps of an organisation, as `organizations.current` answers it. */
interface FakeOrganization {
  subdomain: string;
  name: string;
}

interface Refresh {
  userId: string;
  family: string;
  used: boolean;
}

interface Counters {
  /** `expires_in` of the access tokens it issues. */
  accessSeconds: number;
  refreshes: number;
  reuses: number;
  revoked: number;
  /** Answer the token endpoint with this status, as a broken core would. */
  tokenStatus: number | null;
}

type Keys = Awaited<ReturnType<typeof generateKeyPair>>;

const KID = 'test-key';

const randomToken = () => randomBytes(18).toString('base64url');

const s256 = (verifier: string) => createHash('sha256').update(verifier).digest('base64url');

const oauthError = (res: Response, status: number, error: string) =>
  res.status(status).json({ error, error_description: error });

const Form = z.record(z.string(), z.string());

const createStore = (keys: Keys) => {
  const members = new Map<string, FakeMember>();
  const codes = new Map<string, { userId: string; challenge: string; redirectUri: string }>();
  const refreshes = new Map<string, Refresh>();
  const revokedFamilies = new Set<string>();
  const plans = new Map<string, Plan>();
  const organizations = new Map<string, FakeOrganization>();
  const uninstalled = new Set<string>();
  const customers = new Map<string, FakeContact>();
  const companies = new Map<string, FakeContact>();
  /** Scopes an owner has not approved yet, per organisation. */
  const ungranted = new Map<string, Set<string>>();

  const counters: Counters = {
    accessSeconds: 3600,
    refreshes: 0,
    reuses: 0,
    revoked: 0,
    tokenStatus: null,
  };

  const accessToken = (member: FakeMember) =>
    new SignJWT({
      org: member.orgId,
      role: member.role ?? 'member',
      permissions: member.permissions ?? [],
      scope: 'openid profile email offline_access',
      client_id: 'operation',
    })
      .setProtectedHeader({ alg: 'ES256', typ: 'at+jwt', kid: KID })
      .setIssuer('erxes-core')
      .setAudience('operation')
      .setSubject(member.userId)
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(keys.privateKey);

  const issue = async (member: FakeMember, family?: string) => {
    const refresh = randomToken();

    refreshes.set(refresh, { userId: member.userId, family: family ?? refresh, used: false });

    return {
      access_token: await accessToken(member),
      token_type: 'Bearer',
      expires_in: counters.accessSeconds,
      refresh_token: refresh,
    };
  };

  return {
    members,
    codes,
    refreshes,
    revokedFamilies,
    plans,
    organizations,
    uninstalled,
    customers,
    companies,
    ungranted,
    counters,
    accessToken,
    issue,
  };
};

type Store = ReturnType<typeof createStore>;

const exchange = async (store: Store, form: Record<string, string>, res: Response) => {
  const code = store.codes.get(form.code ?? '');

  store.codes.delete(form.code ?? '');

  const verified =
    code &&
    code.redirectUri === form.redirect_uri &&
    s256(form.code_verifier ?? '') === code.challenge;

  const member = verified ? store.members.get(code.userId) : undefined;

  return member ? res.json(await store.issue(member)) : oauthError(res, 400, 'invalid_grant');
};

const rotate = async (store: Store, form: Record<string, string>, res: Response) => {
  const found = store.refreshes.get(form.refresh_token ?? '');
  const member = found && store.members.get(found.userId);

  if (!found || !member) return oauthError(res, 400, 'invalid_grant');

  // Used before or revoked: it leaked, and the whole family ends.
  if (found.used || store.revokedFamilies.has(found.family)) {
    store.counters.reuses += 1;
    store.revokedFamilies.add(found.family);

    return oauthError(res, 400, 'invalid_grant');
  }

  found.used = true;
  store.counters.refreshes += 1;

  return res.json(await store.issue(member, found.family));
};

const oauthRoutes = (app: Express, store: Store, keys: Keys) => {
  app.post('/core/v1/oauth/token', express.urlencoded({ extended: false }), async (req, res) => {
    const form = Form.parse(req.body);

    if (store.counters.tokenStatus) return res.status(store.counters.tokenStatus).json({});

    if (form.client_id !== 'operation') return oauthError(res, 401, 'invalid_client');

    return form.grant_type === 'authorization_code'
      ? exchange(store, form, res)
      : rotate(store, form, res);
  });

  app.post('/core/v1/oauth/revoke', express.urlencoded({ extended: false }), (req, res) => {
    const found = store.refreshes.get(Form.parse(req.body).token ?? '');

    if (found) {
      store.revokedFamilies.add(found.family);
      store.counters.revoked += 1;
    }

    res.json({});
  });

  app.get('/core/v1/oauth/userinfo', async (req, res) => {
    const bearer = req.get('authorization')?.replace('Bearer ', '') ?? '';
    const { payload } = await jwtVerify(bearer, keys.publicKey);
    const member = store.members.get(payload.sub ?? '');

    res.json({
      sub: payload.sub,
      org: member?.orgId,
      organization: 'acme',
      name: member?.name ?? null,
      email: `${payload.sub}@example.com`,
    });
  });
};

const planRoutes = (app: Express, store: Store) => {
  // Core checks the installation on every call: an uninstalled plugin's token stops at once.
  app.use('/core/v1', (req, res, next) => {
    if (store.uninstalled.has(orgOfToken(req))) return res.status(401).json({});

    return next();
  });

  app.post('/core/v1/plugins/token', express.json(), (req, res) => {
    const { org } = z.object({ org: z.string() }).parse(req.body);

    if (store.uninstalled.has(org)) {
      return res
        .status(403)
        .json({ code: 'NOT_INSTALLED', message: 'operation is not installed here' });
    }

    return res.json({ access_token: `plugin.${org}`, token_type: 'Bearer', expires_in: 900 });
  });

  app.get('/core/v1/organization', (req, res) => {
    const org = orgOfToken(req);
    const known = store.organizations.get(org) ?? { subdomain: org, name: `Org ${org}` };

    res.json({ id: org, ...known, country: null, currency: 'MNT', createdAt: new Date(0) });
  });

  app.get('/core/v1/plan/plugin', (req, res) => {
    const org = orgOfToken(req);
    const plan = store.plans.get(org) ?? { tier: 'pro', access: 'full' };

    if (plan === 'NOT_IN_PLAN') {
      return res.status(402).json({
        defined: true,
        code: 'NOT_IN_PLAN',
        status: 402,
        message: "operation is not in this organisation's plan",
      });
    }

    return res.json({ saas: true, status: 'active', readOnlyUntil: null, ...plan });
  });
};

/** Serves `app` on a free port. */
export const listen = async (app: Express) => {
  const server = await new Promise<ReturnType<Express['listen']>>((resolve) => {
    const listening = app.listen(0, () => resolve(listening));
  });

  const { port } = z
    .custom<AddressInfo>((value) => typeof value === 'object')
    .parse(server.address());

  return { server, url: `http://127.0.0.1:${port}` };
};

/**
 * Core's side of "Sign in with erxes", `saas.pluginPlan`,
 * `organizations.current` and the users, customers and companies lists as a
 * real HTTP server: ES256 access tokens under its own keys, codes bound to a
 * PKCE challenge, refresh tokens that rotate and end their family when reused.
 */
export const startFakeCore = async () => {
  const keys = await generateKeyPair('ES256');
  const jwk = { ...(await exportJWK(keys.publicKey)), kid: KID, alg: 'ES256', use: 'sig' };
  const store = createStore(keys);
  const app = express();

  app.get('/core/v1/.well-known/jwks.json', (_req, res) => {
    res.json({ keys: [jwk] });
  });
  oauthRoutes(app, store, keys);
  planRoutes(app, store);
  recordRoutes(app, store);

  const { server, url } = await listen(app);

  return {
    url,
    counters: store.counters,
    close: () => server.close(),
    member: (member: FakeMember) => store.members.set(member.userId, member),
    plan: (orgId: string, plan: Plan) => store.plans.set(orgId, plan),
    /** The organisation's subdomain and name; by default its id and `Org <id>`. */
    organization: (orgId: string, organization: FakeOrganization) =>
      store.organizations.set(orgId, organization),
    /** Operation uninstalled there: core refuses Operation a token for it. */
    uninstall: (orgId: string) => store.uninstalled.add(orgId),
    install: (orgId: string) => store.uninstalled.delete(orgId),
    customer: (contact: FakeContact) => store.customers.set(contact.id, contact),
    company: (contact: FakeContact) => store.companies.set(contact.id, contact),
    /** The owner hasn't approved `scope` for Operation in the organisation yet. */
    withhold: (orgId: string, scope: string) =>
      store.ungranted.set(orgId, new Set([...(store.ungranted.get(orgId) ?? []), scope])),
    /** What core's authorize page does for a signed-in member: a code bound to the challenge. */
    authorize: (location: string, userId: string) => {
      const params = new URL(location).searchParams;
      const code = randomToken();

      store.codes.set(code, {
        userId,
        challenge: params.get('code_challenge') ?? '',
        redirectUri: params.get('redirect_uri') ?? '',
      });

      return { code, state: params.get('state') ?? '' };
    },
    /** Someone else spends the member's newest refresh token, as a leaked copy would. */
    spendRefreshOf: (userId: string) => {
      const live = [...store.refreshes.values()].filter(
        (refresh) => refresh.userId === userId && !refresh.used,
      );

      for (const refresh of live) refresh.used = true;
    },
  };
};

export type FakeCore = Awaited<ReturnType<typeof startFakeCore>>;
