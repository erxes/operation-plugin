import { type NextFunction, type Request, type Response, Router } from 'express';
import { rpc } from '#/server.ts';
import { cookiesOf, coreDown, refuse, sameOrigin, sessionCookie, siteOf } from './http.ts';
import { CoreUnavailable, type CoreCaller } from './installed.ts';
import { type createPlans, withPlan } from './plans.ts';
import { SESSION_COOKIE, type Sessions } from './sessions.ts';

interface Deps {
  sessions: Sessions;
  planOf: ReturnType<typeof createPlans>;
  core: CoreCaller;
  /** erxes in people's browsers, for "Open erxes" and links to core's pages. */
  erxesUrl: string;
}

/**
 * The member signed in on this organisation's address, or null once the
 * refusal is sent. Permissions are core's for that member and the plan is
 * the organisation's, as inside erxes.
 */
const admitted = async ({ sessions, planOf }: Deps, req: Request, res: Response) => {
  const { orgId } = siteOf(req);

  try {
    const found = await sessions.resolve(orgId, cookiesOf(req)[SESSION_COOKIE]);

    if (!found) {
      res.clearCookie(SESSION_COOKIE, sessionCookie);
      refuse(res, 401, 'SIGN_IN_REQUIRED', 'Sign in with erxes again');

      return null;
    }

    const member = withPlan(found.signIn, await planOf(orgId));

    // Off the plan: closed, as erxes closes it. 402, as core answers NOT_IN_PLAN.
    if (member.access === 'off') {
      refuse(res, 402, 'NOT_IN_PLAN', "Operation is not in your organisation's plan");

      return null;
    }

    return { member, session: found.session };
  } catch (error) {
    if (!(error instanceof CoreUnavailable)) throw error;

    req.log.error({ err: error }, 'standalone sign-in check failed');
    coreDown(res);

    return null;
  }
};

/** The same procedures as inside erxes, for the member signed in here. */
const procedures = (deps: Deps) => async (req: Request, res: Response, next: NextFunction) => {
  const signedIn = await admitted(deps, req, res);

  if (!signedIn) return;

  const { name, email, picture, organization } = signedIn.session;

  const { matched } = await rpc.handle(req, res, {
    prefix: '/api/rpc',
    context: {
      member: signedIn.member,
      core: deps.core,
      account: { name, email, picture, organization, erxesUrl: deps.erxesUrl },
    },
  });

  if (!matched) next();
};

/** `/api/rpc` on standalone Operation, for pages on its own address only. */
export const procedureRoutes = (deps: Deps) => {
  const router = Router();

  router.use('/rpc', sameOrigin, procedures(deps));

  return router;
};
