import { type createCoreClient, CoreTokenError } from '@erxes/plugin-sdk';
import type { OrgFacts } from '#/db/orgs.ts';

/** Core, called as this plugin, for one organisation at a time. */
export type CoreCaller = Pick<ReturnType<typeof createCoreClient>, 'forOrg'>;

/**
 * The organisation's facts (subdomain, name) while Operation is installed
 * there; null when it isn't, or the organisation is unknown.
 */
export type InstallCheck = (orgId: string) => Promise<OrgFacts | null>;

/** Core couldn't be reached to answer; the caller decides what that means. */
export class CoreUnavailable extends Error {}

/**
 * Asks core: it issues Operation a token for an organisation only while
 * Operation is installed there, and answers `NOT_INSTALLED` otherwise
 * (unknown ones too).
 */
export const coreInstallCheck =
  (core: CoreCaller): InstallCheck =>
  async (orgId) => {
    try {
      const { subdomain, name } = await core.forOrg(orgId).organizations.current();

      return { subdomain, name };
    } catch (error) {
      if (error instanceof CoreTokenError && error.code === 'NOT_INSTALLED') return null;

      throw new CoreUnavailable('core could not say whether Operation is installed', {
        cause: error,
      });
    }
  };

const CACHE_MS = 5 * 60_000;

/** Remembers each organisation's answer for a few minutes; a failed check isn't remembered. */
export const cachedInstallCheck = (check: InstallCheck, ttlMs = CACHE_MS): InstallCheck => {
  const answers = new Map<string, { facts: OrgFacts | null; until: number }>();

  return async (orgId) => {
    const known = answers.get(orgId);

    if (known && known.until > Date.now()) return known.facts;

    const facts = await check(orgId);

    answers.set(orgId, { facts, until: Date.now() + ttlMs });

    return facts;
  };
};
