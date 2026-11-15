import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/core.ts';
import { browserOf, hostOf, startStandalone } from '#/test/browser.ts';
import { type FakeCore, startFakeCore } from '#/test/fake-core.ts';

const ORG = 'org-session';
const CLOSED = 'org-session-closed';

let fake: FakeCore;
let operation: Awaited<ReturnType<typeof startStandalone>>;

beforeAll(async () => {
  fake = await startFakeCore();
  operation = await startStandalone(fake);
  await operation.introduce(ORG);
  await operation.introduce(CLOSED);
});

afterAll(() => {
  operation.server.close();
  fake.close();
});

/** A member signed in on their organisation's address. */
const signedIn = async (userId: string, orgId = ORG) => {
  fake.member({ userId, orgId, permissions: [PERMISSIONS.teamView] });

  const page = browserOf(operation.url, hostOf(orgId));

  await page.signIn(fake, userId);

  return page;
};

describe('the session', () => {
  it('refreshes an ended access token once, even for requests at the same time', async () => {
    fake.counters.accessSeconds = 30;

    const page = await signedIn('jon');

    fake.counters.accessSeconds = 3600;

    const before = { ...fake.counters };

    const lists = await Promise.all(Array.from({ length: 5 }, () => page.client.teams.list({})));

    expect(lists).toEqual(Array.from({ length: 5 }, () => []));
    expect(fake.counters.refreshes - before.refreshes).toBe(1);
    expect(fake.counters.reuses).toBe(before.reuses);
  });

  it('ends when core sees a refresh token reused', async () => {
    fake.counters.accessSeconds = 30;

    const page = await signedIn('kim');

    await page.client.teams.list({});
    fake.spendRefreshOf('kim');
    await expect(page.client.teams.list({})).rejects.toMatchObject({ status: 401 });
    expect(page.jar.has('__Host-operation-session')).toBe(false);
    fake.counters.accessSeconds = 3600;
  });

  it('stays while core is down, and says so', async () => {
    fake.counters.accessSeconds = 30;

    const page = await signedIn('lou');

    fake.counters.accessSeconds = 3600;
    fake.counters.tokenStatus = 500;

    try {
      await expect(page.client.teams.list({})).rejects.toMatchObject({ status: 503 });
    } finally {
      fake.counters.tokenStatus = null;
    }

    await expect(page.client.teams.list({})).resolves.toEqual([]);
  });

  it('closes Operation when it leaves the plan', async () => {
    fake.plan(CLOSED, 'NOT_IN_PLAN');

    const page = await signedIn('max', CLOSED);

    await expect(page.client.teams.list({})).rejects.toMatchObject({ status: 402 });
  });

  it('takes calls from its own pages only', async () => {
    const page = await signedIn('ned');

    const crossSite = await page.send('/api/rpc/teams/list', {
      method: 'POST',
      headers: {
        origin: 'https://evil.example',
        'sec-fetch-site': 'cross-site',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ json: {} }),
    });

    expect(crossSite.status).toBe(403);
  });

  it('signs out from its own page only, and revokes the session at core', async () => {
    const page = await signedIn('lee');

    const crossSite = await page.send('/auth/logout', {
      method: 'POST',
      headers: { origin: 'https://evil.example' },
    });

    expect(crossSite.status).toBe(403);

    const revoked = fake.counters.revoked;
    const signOut = await page.send('/auth/logout', { method: 'POST' });

    expect(signOut.headers.get('location')).toBe('/signed-out');
    expect(fake.counters.revoked).toBe(revoked + 1);
    expect(page.jar.size).toBe(0);
    await expect(page.client.teams.list({})).rejects.toMatchObject({ status: 401 });
  });
});
