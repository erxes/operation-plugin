import { call } from '@orpc/server';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/core.ts';
import { withOrg } from '#/db/client.ts';
import { githubApps } from '#/db/github.ts';
import { router } from '#/router.ts';
import { WEBHOOK_SECRET } from '#/test/github.ts';
import { type GitHubWorld, githubWorld } from '#/test/githubFlow.ts';
import { as, memberOf, newOrg } from '#/test/helpers.ts';

let world: GitHubWorld;

beforeAll(async () => {
  world = await githubWorld();
});

afterAll(() => {
  world.server.close();
});

describe('connecting GitHub', () => {
  it("hands GitHub a manifest that points at the organisation's own address", async () => {
    const orgId = newOrg();
    const admin = memberOf(orgId, 'admin');

    const { url, manifest } = await call(
      router.github.connect,
      { origin: 'https://acme.erxes.io', organization: 'acme' },
      as(admin),
    );

    const parsed: unknown = JSON.parse(manifest);
    const at = `https://acme.erxes.io/core/v1/plugins/operation/public/${orgId}/github`;

    expect(url).toMatch(/^https:\/\/github\.com\/organizations\/acme\/settings\/apps\/new\?state=/);
    expect(parsed).toMatchObject({
      public: false,
      hook_attributes: { url: `${at}/webhook` },
      redirect_url: `${at}/created`,
      setup_url: `${at}/installed`,
      default_permissions: { issues: 'write', pull_requests: 'read' },
    });
  });

  it('keeps the new app, sends the member on to install it, then back to settings', async () => {
    const orgId = newOrg();
    const admin = memberOf(orgId, 'admin');

    const { url } = await call(
      router.github.connect,
      { origin: 'https://acme.erxes.io' },
      as(admin),
    );

    const state = new URL(url).searchParams.get('state') ?? '';

    const created = await world.publicCall(orgId, 'GET', `created?code=abc&state=${state}`);

    expect(created.status).toBe(302);
    expect(created.headers.get('location')).toBe(
      'https://github.com/apps/acme-operation/installations/new',
    );

    const installed = await world.publicCall(orgId, 'GET', 'installed?installation_id=77');

    expect(installed.headers.get('location')).toBe(
      'https://acme.erxes.io/operation/settings/github?installed=1',
    );

    const settings = await call(router.github.get, {}, as(admin));

    expect(settings.app).toMatchObject({ appId: 9001, slug: 'acme-operation', ownerLogin: 'acme' });
    expect(settings.app).not.toHaveProperty('secrets');

    // GitHub's keys are stored encrypted, never as GitHub sent them.
    const [stored] = await withOrg(orgId, (tx) => tx.select().from(githubApps));

    expect(stored?.secrets).toMatch(/^v1:/);
    expect(stored?.secrets).not.toContain(WEBHOOK_SECRET);
    expect(stored?.secrets).not.toContain('PRIVATE KEY');
    expect(settings.installations).toMatchObject([{ installationId: 77, accountLogin: 'acme' }]);

    // The link works once: a second use, or a code GitHub refuses, starts nothing.
    expect((await world.publicCall(orgId, 'GET', `created?code=abc&state=${state}`)).status).toBe(
      400,
    );
  });

  it("refuses an installation that isn't the organisation's app", async () => {
    const { orgId } = await world.connected();

    expect((await world.publicCall(orgId, 'GET', 'installed?installation_id=12345')).status).toBe(
      404,
    );
  });

  it('refuses a GitHub code the member did not start here', async () => {
    const { orgId, state } = await world.connected();

    expect((await world.publicCall(orgId, 'GET', `created?code=abc&state=${state}`)).status).toBe(
      400,
    );
    expect((await world.publicCall(newOrg(), 'GET', 'created?code=abc&state=nope')).status).toBe(
      400,
    );
  });

  it('answers only calls core forwarded', async () => {
    const response = await fetch(`${world.base}/api/public/github/webhook`, {
      method: 'POST',
      body: '{}',
    });

    expect(response.status).toBe(401);
  });

  it('needs operation.github.manage to connect or choose repositories', async () => {
    const { orgId, team } = await world.connected();
    const member = memberOf(orgId, 'member', [PERMISSIONS.teamView, PERMISSIONS.taskView]);

    await expect(
      call(router.github.connect, { origin: 'https://acme.erxes.io' }, as(member)),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(
      call(
        router.github.addRepo,
        {
          teamId: team.id,
          installationId: 77,
          repoId: 502,
          fullName: 'acme/api',
          importIssues: true,
          createIssues: false,
        },
        as(member),
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });

    // Viewing the connection is for every member: it holds no secrets.
    expect((await call(router.github.get, {}, as(member))).repos).toHaveLength(1);
  });

  it('lists the repositories GitHub gives the app, and one team per repository', async () => {
    const { admin, team } = await world.connected();

    expect(await call(router.github.repositories, {}, as(admin))).toEqual([
      { installationId: 77, repoId: 502, fullName: 'acme/api', private: true },
      { installationId: 77, repoId: 501, fullName: 'acme/web', private: false },
    ]);

    await expect(
      call(
        router.github.addRepo,
        {
          teamId: team.id,
          installationId: 77,
          repoId: 501,
          fullName: 'acme/web',
          importIssues: true,
          createIssues: false,
        },
        as(admin),
      ),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('removes the app from GitHub and forgets it on disconnect', async () => {
    const { admin } = await world.connected();

    const { htmlUrl } = await call(router.github.disconnect, {}, as(admin));

    expect(htmlUrl).toBe('https://github.com/apps/acme-operation');
    expect(world.github.calls).toContainEqual(
      expect.objectContaining({ method: 'DELETE', path: '/app/installations/77' }),
    );
    expect(await call(router.github.get, {}, as(admin))).toEqual({
      app: null,
      installations: [],
      repos: [],
    });
    // A page still showing the picker refetches it: nothing to list, nothing refused.
    expect(await call(router.github.repositories, {}, as(admin))).toEqual([]);
  });
});

describe('webhooks', () => {
  it("count only when signed with the app's own secret", async () => {
    const { orgId, admin } = await world.connected();

    expect((await world.webhook(orgId, 'ping', {}, { secret: 'someone-else' })).status).toBe(401);
    expect((await call(router.github.get, {}, as(admin))).app?.lastEventAt).toBeNull();

    expect((await world.webhook(orgId, 'ping', {})).status).toBe(202);
    expect((await call(router.github.get, {}, as(admin))).app?.lastEventAt).toBeInstanceOf(Date);
  });

  it('reach only the organisation the address names, which must have connected', async () => {
    expect((await world.webhook(newOrg(), 'ping', {})).status).toBe(404);
  });

  it('forget an installation removed on GitHub, with its repositories', async () => {
    const { orgId, admin } = await world.connected();

    await world.webhook(orgId, 'installation', {
      action: 'deleted',
      installation: { id: 77, account: { login: 'acme' }, repository_selection: 'all' },
    });
    await world.runJobs(orgId);

    const settings = await call(router.github.get, {}, as(admin));

    expect(settings.installations).toEqual([]);
    expect(settings.repos).toEqual([]);
  });
});
