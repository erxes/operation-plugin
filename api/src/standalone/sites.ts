import type { Request } from 'express';
import type { StandaloneSettings } from '#/config.ts';
import { orgOfSubdomain, registeredOrgs } from '#/db/orgs.ts';

/** One organisation's standalone Operation: its id, and its own address. */
export interface Site {
  orgId: string;
  /** `https://acme.operation.example.com`: where its pages, cookies and calls live. */
  origin: string;
}

/** A label core allows as a subdomain. */
const SUBDOMAIN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/** How long an address keeps its answer, found or not. */
const TTL_MS = 30_000;

/** Remembers each answer for a short while; a failure is asked again next time. */
const cached = <T>(ask: (key: string) => Promise<T>) => {
  const answers = new Map<string, { value: Promise<T>; until: number }>();

  return (key: string) => {
    const known = answers.get(key);

    if (known && known.until > Date.now()) return known.value;

    const value = ask(key);

    answers.set(key, { value, until: Date.now() + TTL_MS });
    value.catch(() => answers.delete(key));

    return value;
  };
};

/** Several organisations behind a fixed address: the operator must name one. */
const SEVERAL =
  'Standalone Operation has a fixed address but Operation serves several organisations: set OPERATION_STANDALONE_ORG, or put {subdomain} in OPERATION_STANDALONE_URL';

/** The one organisation Operation serves, or null before any (or with several). */
const onlyOrg = async () => {
  const orgIds = await registeredOrgs();

  return orgIds.length === 1 ? (orgIds[0] ?? null) : null;
};

/**
 * Refuses to start a fixed address without OPERATION_STANDALONE_ORG once
 * Operation serves several organisations: which one a person meant can't be told.
 */
export const assertOneOrg = async ({ url, org }: Pick<StandaloneSettings, 'url' | 'org'>) => {
  if (url.includes('{subdomain}') || org) return;

  if ((await registeredOrgs()).length > 1) throw new Error(SEVERAL);
};

/**
 * Finds the organisation a request is for from its host. With `{subdomain}`
 * in the address, the subdomain names it, looked up in Operation's registry
 * (`operation_orgs`, core's subdomains); a fixed address serves
 * OPERATION_STANDALONE_ORG, else the only organisation Operation serves.
 * Null for any other host.
 */
export const createSites = ({ url, org }: Pick<StandaloneSettings, 'url' | 'org'>) => {
  const [, protocol = 'https:', template = ''] = /^(https?:)\/\/(.+)$/.exec(url) ?? [];
  const [before = '', after = ''] = template.toLowerCase().split('{subdomain}');
  const perOrg = template.includes('{subdomain}');
  const bySubdomain = cached(async (subdomain) => (await orgOfSubdomain(subdomain))?.id ?? null);
  const fixedOrg = cached(async () => org ?? onlyOrg());

  const subdomainOf = (host: string) => {
    if (!host.startsWith(before) || !host.endsWith(after)) return null;

    const subdomain = host.slice(before.length, host.length - after.length);

    return SUBDOMAIN.test(subdomain) ? subdomain : null;
  };

  return async (req: Request): Promise<Site | null> => {
    const host = (req.get('host') ?? '').toLowerCase();
    const origin = `${protocol}//${host}`;

    if (!perOrg) {
      const orgId = host === before ? await fixedOrg('') : null;

      return orgId ? { orgId, origin } : null;
    }

    const subdomain = subdomainOf(host);
    const orgId = subdomain ? await bySubdomain(subdomain) : null;

    return orgId ? { orgId, origin } : null;
  };
};

export type Sites = ReturnType<typeof createSites>;
