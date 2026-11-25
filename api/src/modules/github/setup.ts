import { randomBytes } from 'node:crypto';
import { and, eq, gt, lt } from 'drizzle-orm';
import { z } from 'zod';
import { config, PLUGIN } from '#/config.ts';
import { AUDIT, PERMISSIONS } from '#/core.ts';
import { withOrg } from '#/db/client.ts';
import { liveSignal, recordAudit } from '#/db/core-functions.ts';
import { githubApps, githubSetups } from '#/db/github.ts';
import { logger } from '#/logger.ts';
import { writes } from '#/orpc.ts';
import { anonymous, asApp, isGone } from './client.ts';
import { sealSecrets } from './secrets.ts';
import { getApp, saveInstallation } from './store.ts';

// Connecting GitHub, in one go: Operation hands the browser a manifest, the member confirms it on
// GitHub, GitHub makes the organisation's own private app and sends the member back with a code,
// Operation trades the code for the app's keys and sends the member on to install it.

/** Where Operation's GitHub settings are in erxes. */
const SETTINGS_PATH = '/operation/settings/github';

/** A setup link works for an hour. */
const SETUP_MS = 60 * 60_000;

/** What a public route answers: a redirect, or a short text for the person who followed it. */
export type Answer = { status: number; location?: string; text?: string };

/** `https://acme.erxes.io`: an address with nothing after the host. */
const Origin = z
  .url({ protocol: /^https?$/ })
  .refine((url) => new URL(url).origin === url, 'Send the address without a path');

/** A GitHub organisation's login. */
const Login = z.string().regex(/^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i, 'Not a GitHub login');

/** GitHub reaches the organisation's plugin at core's public route, on the address members use. */
const publicUrl = (origin: string, orgId: string, path: string) =>
  `${origin}/core/v1/plugins/${PLUGIN}/public/${orgId}/github/${path}`;

const manifestOf = (origin: string, orgId: string, name: string) => ({
  name,
  url: `${origin}/operation`,
  description: 'Links issues and pull requests to tasks in erxes Operation.',
  hook_attributes: { url: publicUrl(origin, orgId, 'webhook'), active: true },
  redirect_url: publicUrl(origin, orgId, 'created'),
  setup_url: publicUrl(origin, orgId, 'installed'),
  setup_on_update: true,
  public: false,
  default_permissions: { issues: 'write', pull_requests: 'read', metadata: 'read' },
  default_events: ['issues', 'pull_request', 'pull_request_review'],
});

/**
 * Starts a connect: the form the browser posts to GitHub (`url`, with `manifest` as its field).
 * `organization` makes the app on that GitHub organisation, otherwise on the member's account.
 */
const connect = writes(PERMISSIONS.githubManage)
  .route({
    summary:
      'Start connecting GitHub: the URL and app manifest the browser posts; valid for 1 hour',
  })
  .input(z.object({ origin: Origin, organization: Login.optional() }))
  .output(z.object({ url: z.string(), manifest: z.string() }))
  .handler(async ({ input, context: { tx, member } }) => {
    const id = randomBytes(24).toString('base64url');

    await tx.delete(githubSetups).where(lt(githubSetups.expiresAt, new Date()));
    await tx.insert(githubSetups).values({
      id,
      orgId: member.orgId,
      webOrigin: input.origin,
      createdBy: member.userId,
      expiresAt: new Date(Date.now() + SETUP_MS),
    });

    // App names are unique across GitHub (34 characters at most); the member can change it there.
    const name = `${input.organization ?? 'erxes'} Operation ${id.slice(0, 4)}`.slice(0, 34);

    const path = input.organization
      ? `/organizations/${input.organization}/settings/apps/new`
      : '/settings/apps/new';

    return {
      url: `${config.githubUrl}${path}?state=${id}`,
      manifest: JSON.stringify(manifestOf(input.origin, member.orgId, name)),
    };
  });

export const setupProcedures = { connect };

const expired: Answer = {
  status: 400,
  text: 'This GitHub link has expired or was used already. Connect again from Operation settings.',
};

/** `/github/created?code&state`: GitHub made the app. Keep its keys, then go install it. */
export const appCreated = async (orgId: string, query: URLSearchParams): Promise<Answer> => {
  const code = query.get('code') ?? '';
  const state = query.get('state') ?? '';

  if (!/^\w{1,100}$/.test(code) || !/^[\w-]{1,64}$/.test(state)) return expired;

  const [setup] = await withOrg(orgId, (tx) =>
    tx
      .delete(githubSetups)
      .where(and(eq(githubSetups.id, state), gt(githubSetups.expiresAt, new Date())))
      .returning(),
  );

  if (!setup) return expired;

  const app = await anonymous()
    .request('POST /app-manifests/{code}/conversions', { code })
    .then((response) => response.data)
    .catch((error: unknown) => {
      if (!isGone(error)) throw error;

      logger.warn({ err: error, orgId }, 'GitHub refused the app code');

      return null;
    });

  if (!app) return expired;

  const values = {
    appId: app.id,
    slug: app.slug ?? '',
    name: app.name,
    ownerLogin: app.owner && 'login' in app.owner ? app.owner.login : '',
    ownerAvatarUrl: app.owner && 'avatar_url' in app.owner ? app.owner.avatar_url : null,
    htmlUrl: app.html_url,
    secrets: sealSecrets(orgId, { privateKey: app.pem, webhookSecret: app.webhook_secret ?? '' }),
    webOrigin: setup.webOrigin,
    lastEventAt: null,
    createdBy: setup.createdBy,
  };

  await withOrg(orgId, async (tx) => {
    // A new app replaces the old one, and its installations with it.
    await tx.delete(githubApps);
    await tx.insert(githubApps).values({ orgId, ...values });
    await recordAudit(tx, { orgId, userId: setup.createdBy }, AUDIT.githubConnected, {
      type: 'github_app',
      id: String(app.id),
      label: app.name,
    });
    await liveSignal(tx, orgId, 'github');
  });

  return { status: 302, location: `${config.githubUrl}/apps/${values.slug}/installations/new` };
};

/** `/github/installed?installation_id`: the app was installed or its repositories changed. */
export const appInstalled = async (orgId: string, query: URLSearchParams): Promise<Answer> => {
  const installationId = Number(query.get('installation_id'));
  const app = await withOrg(orgId, getApp);

  if (!app) return { status: 404, text: 'GitHub is not connected to this organisation.' };

  if (!Number.isSafeInteger(installationId) || installationId <= 0) {
    return { status: 302, location: `${app.webOrigin}${SETTINGS_PATH}` };
  }

  // Only GitHub can say the installation is this app's: the address alone proves nothing.
  const installation = await asApp(app)
    .request('GET /app/installations/{installation_id}', { installation_id: installationId })
    .then((response) => response.data)
    .catch((error: unknown) => {
      if (isGone(error)) return null;

      throw error;
    });

  if (!installation) return { status: 404, text: 'This installation is not your GitHub app.' };

  await withOrg(orgId, (tx) =>
    saveInstallation(tx, orgId, {
      id: installation.id,
      account:
        installation.account && 'login' in installation.account ? installation.account : null,
      repository_selection: installation.repository_selection,
    }),
  );

  return { status: 302, location: `${app.webOrigin}${SETTINGS_PATH}?installed=1` };
};
