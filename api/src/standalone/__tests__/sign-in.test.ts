import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/core.ts';
import { browserOf, ERXES, hostOf, startStandalone } from '#/test/browser.ts';
import { type FakeCore, startFakeCore } from '#/test/fake-core.ts';

const ORG = 'org-sign-in';
const OTHER = 'org-sign-in-other';

let fake: FakeCore;
let operation: Awaited<ReturnType<typeof startStandalone>>;

beforeAll(async () => {
  fake = await startFakeCore();
  operation = await startStandalone(fake);
  await operation.introduce(ORG);
  await operation.introduce(OTHER);
});

afterAll(() => {
  operation.server.close();
  fake.close();
});

/** A member of the organisation, on its address, not signed in yet. */
const memberPage = (userId: string, permissions: string[] = [PERMISSIONS.teamView]) => {
  fake.member({ userId, orgId: ORG, permissions, name: `Name ${userId}` });

  return browserOf(operation.url, hostOf(ORG));
};

const refusalOf = (callback: Response) => callback.headers.get('location');

describe('sign in with erxes', () => {
  it('sends the member to core with PKCE and the organisation’s own callback', async () => {
    const page = memberPage('ann');
    const start = await page.send('/auth/erxes?returnTo=/operation/projects');
    const location = new URL(start.headers.get('location') ?? '');

    expect(start.status).toBe(302);
    expect(`${location.origin}${location.pathname}`).toBe(`${ERXES}/core/v1/oauth/authorize`);
    expect(Object.fromEntries(location.searchParams)).toMatchObject({
      client_id: 'operation',
      redirect_uri: `https://${hostOf(ORG)}/auth/callback`,
      response_type: 'code',
      scope: 'openid profile email offline_access',
      code_challenge_method: 'S256',
    });
    expect(location.searchParams.get('code_challenge')).toMatch(/^[\w-]{43}$/);
    expect(page.jar.get('__Host-operation-erxes')).not.toContain(
      location.searchParams.get('state'),
    );
  });

  it('signs the member in with core’s permissions, behind its own cookie', async () => {
    const page = memberPage('ben');
    const { callback } = await page.signIn(fake, 'ben', '/operation/projects');

    expect(callback.status).toBe(303);
    expect(callback.headers.get('location')).toBe('/operation/projects');

    const cookie = callback.headers
      .getSetCookie()
      .find((line) => line.startsWith('__Host-operation-session='));

    expect(cookie).toMatch(/; Path=\/; .*HttpOnly; Secure; SameSite=Lax/);
    expect(cookie).not.toMatch(/eyJ/);
    await expect(page.client.account()).resolves.toMatchObject({
      name: 'Name ben',
      erxesUrl: ERXES,
    });
    await expect(page.client.settings.me()).resolves.toMatchObject({
      userId: 'ben',
      permissions: [PERMISSIONS.teamView],
    });
    await expect(page.client.teams.list({})).resolves.toEqual([]);
    await expect(page.client.teams.create({ name: 'Support' })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });

  it('opens nothing without signing in', async () => {
    const page = browserOf(operation.url, hostOf(ORG));

    await expect(page.client.teams.list({})).rejects.toMatchObject({ status: 401 });
  });

  it('refuses a member of another organisation on this one’s address, and revokes at core', async () => {
    fake.member({ userId: 'outsider', orgId: OTHER, permissions: [PERMISSIONS.teamView] });

    const page = browserOf(operation.url, hostOf(ORG));
    const before = fake.counters.revoked;
    const { callback } = await page.signIn(fake, 'outsider');

    expect(refusalOf(callback)).toBe('/sign-in-refused?reason=other-organisation');
    expect(fake.counters.revoked).toBe(before + 1);
    expect(page.jar.has('__Host-operation-session')).toBe(false);
  });

  it('refuses a callback with another state, another verifier or no sign-in cookie', async () => {
    const victim = memberPage('fay');
    const attacker = memberPage('gus');
    const own = await victim.send('/auth/erxes');
    const theirs = await attacker.send('/auth/erxes');
    // The attacker's code, bound to the attacker's challenge, under the victim's state.
    const { code } = fake.authorize(theirs.headers.get('location') ?? '', 'fay');
    const state = new URL(own.headers.get('location') ?? '').searchParams.get('state') ?? '';

    expect(refusalOf(await victim.send(`/auth/callback?code=${code}&state=${state}`))).toBe(
      '/sign-in-refused?reason=expired',
    );
    expect(refusalOf(await victim.send(`/auth/callback?code=${code}&state=forged`))).toBe(
      '/sign-in-refused?reason=expired',
    );

    const stranger = browserOf(operation.url, hostOf(ORG));

    expect(refusalOf(await stranger.send(`/auth/callback?code=${code}&state=${state}`))).toBe(
      '/sign-in-refused?reason=expired',
    );
    expect(victim.jar.has('__Host-operation-session')).toBe(false);
  });

  it('returns only to its own pages, and says so when core fails or the member cancels', async () => {
    const page = memberPage('hal');

    expect(
      (await page.signIn(fake, 'hal', '//evil.example/steal')).callback.headers.get('location'),
    ).toBe('/operation');
    expect(refusalOf(await page.send('/auth/callback?error=access_denied'))).toBe(
      '/sign-in-refused?reason=cancelled',
    );

    fake.counters.tokenStatus = 500;

    const failed = await page.signIn(fake, 'hal');

    fake.counters.tokenStatus = null;
    expect(refusalOf(failed.callback)).toBe('/sign-in-refused?reason=failed');
  });
});
