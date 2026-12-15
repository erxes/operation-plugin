import { type PublicRoutes, queryOf } from '#/modules/public.ts';
import { appCreated, appInstalled } from './setup.ts';
import { receiveWebhook } from './webhook.ts';

/** What GitHub calls at the organisation's address, by method and path under `/github`. */
export const githubRoutes: PublicRoutes = {
  'POST webhook': (orgId, req, body) => receiveWebhook(orgId, req.headers, body),
  'GET created': (orgId, req) => appCreated(orgId, queryOf(req)),
  'GET installed': (orgId, req) => appInstalled(orgId, queryOf(req)),
};
