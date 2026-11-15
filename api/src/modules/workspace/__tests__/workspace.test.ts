import { call } from '@orpc/server';
import { createCoreClient } from '@erxes/plugin-sdk';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/core.ts';
import { router } from '#/router.ts';
import { type FakeCore, startFakeCore } from '#/test/fake-core.ts';
import { as, memberOf, newOrg } from '#/test/helpers.ts';

let fake: FakeCore;
let core: ReturnType<typeof createCoreClient>;

beforeAll(async () => {
  fake = await startFakeCore();
  core = createCoreClient({
    coreUrl: fake.url,
    plugin: 'operation',
    clientSecret: 'test-secret-'.padEnd(32, 'x'),
  });
});

afterAll(() => {
  fake.close();
});

describe('team members through Operation', () => {
  it('names members by id and finds them by name, in the member’s organisation', async () => {
    const orgId = newOrg();

    fake.member({ userId: 'u-ann', orgId, name: 'Ann Bold' });
    fake.member({ userId: 'u-ben', orgId, name: 'Ben Hill' });
    fake.member({ userId: 'u-out', orgId: newOrg(), name: 'Ann Other' });

    const viewer = as(memberOf(orgId, 'u-ann', [PERMISSIONS.teamView]), core);

    await expect(call(router.members, { ids: ['u-ben', 'u-out'] }, viewer)).resolves.toEqual([
      {
        id: 'u-ben',
        email: 'u-ben@example.com',
        username: null,
        fullName: 'Ben Hill',
        avatarUrl: null,
        status: 'active',
      },
    ]);
    await expect(call(router.members, { search: 'Ann' }, viewer)).resolves.toMatchObject([
      { id: 'u-ann' },
    ]);
    await expect(call(router.members, { ids: [] }, viewer)).resolves.toEqual([]);
  });

  it('needs Operation’s view permission, and says when the owner hasn’t granted users:read', async () => {
    const orgId = newOrg();

    await expect(
      call(router.members, {}, as(memberOf(orgId, 'none', []), core)),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });

    fake.withhold(orgId, 'users:read');
    await expect(call(router.members, {}, as(memberOf(orgId), core))).rejects.toMatchObject({
      message: 'operation needs the users:read scope',
    });
  });
});

describe('contacts through Operation', () => {
  it('names customers and companies, and nothing more of them', async () => {
    const orgId = newOrg();

    fake.customer({ id: 'c-1', orgId, name: 'Saraa', email: 'saraa@example.com' });
    fake.company({ id: 'co-1', orgId, name: 'Nomin LLC', email: 'hello@nomin.example' });

    const viewer = as(memberOf(orgId, 'u-view', [PERMISSIONS.taskView]), core);

    await expect(call(router.contacts.customers, { search: 'Sar' }, viewer)).resolves.toEqual([
      {
        id: 'c-1',
        firstName: 'Saraa',
        middleName: null,
        lastName: null,
        primaryEmail: 'saraa@example.com',
        primaryPhone: null,
      },
    ]);
    await expect(call(router.contacts.companies, { ids: ['co-1'] }, viewer)).resolves.toEqual([
      {
        id: 'co-1',
        primaryName: 'Nomin LLC',
        primaryEmail: 'hello@nomin.example',
        primaryPhone: null,
      },
    ]);
  });

  it('needs the task view permission', async () => {
    const member = as(memberOf(newOrg(), 'u-team', [PERMISSIONS.teamView]), core);

    await expect(call(router.contacts.customers, {}, member)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });
});
