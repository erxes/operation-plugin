import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/core.ts';
import { browserOf, hostOf, startStandalone } from '#/test/browser.ts';
import { type FakeCore, startFakeCore } from '#/test/fake-core.ts';

const ACME = 'org-sites-acme';
const GLOBEX = 'org-sites-globex';

let fake: FakeCore;
let perOrg: Awaited<ReturnType<typeof startStandalone>>;
let fixed: Awaited<ReturnType<typeof startStandalone>>;

beforeAll(async () => {
  fake = await startFakeCore();
  fake.organization(ACME, { subdomain: 'acme', name: 'Acme LLC' });
  fake.organization(GLOBEX, { subdomain: 'globex', name: 'Globex' });
  perOrg = await startStandalone(fake);
  fixed = await startStandalone(fake, { url: 'https://operation.mms.example.test', org: GLOBEX });
  await perOrg.introduce(ACME);
  await perOrg.introduce(GLOBEX);
});

afterAll(() => {
  perOrg.server.close();
  fixed.server.close();
  fake.close();
});

describe('one address per organisation', () => {
  it('finds the organisation from the subdomain core gave it', async () => {
    fake.member({ userId: 'anu', orgId: ACME, permissions: [PERMISSIONS.teamView] });

    const page = browserOf(perOrg.url, hostOf('acme'));
    const { location, callback } = await page.signIn(fake, 'anu');

    expect(new URL(location).searchParams.get('redirect_uri')).toBe(
      'https://acme.operation.example.test/auth/callback',
    );
    expect(callback.headers.get('location')).toBe('/operation/tasks');
    await expect(page.client.settings.me()).resolves.toMatchObject({ userId: 'anu' });

    // Acme's member on Globex's address belongs to another organisation.
    const elsewhere = browserOf(perOrg.url, hostOf('globex'));

    expect((await elsewhere.signIn(fake, 'anu')).callback.headers.get('location')).toBe(
      '/sign-in-refused?reason=other-organisation',
    );
  });

  it('answers 404 to a host it doesn’t know, and to an organisation without Operation', async () => {
    for (const host of [
      hostOf('nobody'),
      'operation.example.test',
      'acme.operation.example.test.evil',
      'x.y.operation.example.test',
    ]) {
      const answer = await browserOf(perOrg.url, host).send('/auth/erxes');

      expect(answer.status).toBe(404);
    }

    fake.uninstall(GLOBEX);

    try {
      expect((await browserOf(perOrg.url, hostOf('globex')).send('/auth/erxes')).status).toBe(404);
    } finally {
      fake.install(GLOBEX);
    }
  });

  it('keeps the session on the organisation’s own host', async () => {
    fake.member({ userId: 'bat', orgId: ACME, permissions: [PERMISSIONS.teamView] });

    const page = browserOf(perOrg.url, hostOf('acme'));

    await page.signIn(fake, 'bat');

    const onGlobex = browserOf(perOrg.url, hostOf('globex'));

    onGlobex.jar.set('__Host-operation-session', page.jar.get('__Host-operation-session') ?? '');
    await expect(onGlobex.client.teams.list({})).rejects.toMatchObject({ status: 401 });
  });
});

describe('a fixed address', () => {
  it('serves OPERATION_STANDALONE_ORG on its own host only', async () => {
    fake.member({ userId: 'gerel', orgId: GLOBEX, permissions: [PERMISSIONS.teamView] });

    const page = browserOf(fixed.url, 'operation.mms.example.test');

    await page.signIn(fake, 'gerel');
    await expect(page.client.settings.me()).resolves.toMatchObject({ userId: 'gerel' });

    const other = await browserOf(fixed.url, 'acme.operation.mms.example.test').send('/auth/erxes');

    expect(other.status).toBe(404);
  });
});
