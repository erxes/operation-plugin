import { parse } from 'cookie';
import type { CookieOptions, NextFunction, Request, Response } from 'express';
import { registerOrg } from '#/db/orgs.ts';
import { CoreUnavailable, type InstallCheck } from './installed.ts';
import type { Site, Sites } from './sites.ts';

/** Cookies from the request. */
export const cookiesOf = (req: Request) => parse(req.get('cookie') ?? '');

/** A session cookie: HttpOnly, Secure, SameSite=Lax, for the whole of this exact host. */
export const sessionCookie: CookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: 'lax',
  path: '/',
};

export const refuse = (res: Response, status: number, code: string, message: string) => {
  res.status(status).json({ error: { code, message } });
};

/** Core is down: the session stays, the page says so and tries again. */
export const coreDown = (res: Response) =>
  refuse(res, 503, 'CORE_UNAVAILABLE', 'erxes is not answering. Try again in a moment.');

const sites = new WeakMap<Request, Site>();

/** The organisation the request's host names; `withSite` has found it. */
export const siteOf = (req: Request) => {
  const site = sites.get(req);

  if (!site) throw new Error('the request has no site');

  return site;
};

/**
 * Finds the organisation from the host and checks Operation is installed
 * there, keeping core's facts in the registry. Any other host, or an
 * organisation without Operation, gets 404.
 */
export const withSite =
  (find: Sites, installed: InstallCheck) =>
  async (req: Request, res: Response, next: NextFunction) => {
    const site = await find(req);

    const facts =
      site &&
      (await installed(site.orgId).catch((error: unknown) => {
        if (!(error instanceof CoreUnavailable)) throw error;

        req.log.error({ err: error, orgId: site.orgId }, 'core did not answer the install check');

        return undefined;
      }));

    if (facts === undefined) {
      coreDown(res);

      return;
    }

    if (!site || !facts) {
      res.status(404).type('text').send('Not found');

      return;
    }

    await registerOrg(site.orgId, facts);
    sites.set(req, site);
    next();
  };

/** A call or a change must come from this organisation's own pages: cookies ride along cross-site too. */
export const sameOrigin = (req: Request, res: Response, next: NextFunction) => {
  const fetchSite = req.get('sec-fetch-site');

  if (fetchSite ? fetchSite === 'same-origin' : req.get('origin') === siteOf(req).origin) {
    next();

    return;
  }

  refuse(res, 403, 'CROSS_SITE', 'Cross-site request blocked');
};
