import { call } from '@orpc/server';
import { describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/core.ts';
import { router } from '#/router.ts';
import { as, memberOf, newOrg } from '#/test/helpers.ts';

describe('settings', () => {
  it('tells the UI who is signed in and what they may change', async () => {
    const orgId = newOrg();
    const reader = memberOf(orgId, 'reader', [PERMISSIONS.teamView, 'contacts.view']);

    expect(await call(router.settings.me, undefined, as(reader))).toEqual({
      userId: 'reader',
      permissions: [PERMISSIONS.teamView],
      canChange: true,
    });
    await expect(
      call(router.settings.me, undefined, as(memberOf(orgId, 'none', []))),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('keeps the time zone, and refuses one that is not', async () => {
    const admin = memberOf(newOrg());

    expect(await call(router.settings.get, undefined, as(admin))).toEqual({ timezone: 'UTC' });
    await call(router.settings.update, { timezone: 'Asia/Ulaanbaatar' }, as(admin));
    expect(await call(router.settings.get, undefined, as(admin))).toEqual({
      timezone: 'Asia/Ulaanbaatar',
    });
    await expect(
      call(router.settings.update, { timezone: 'Mars/Olympus' }, as(admin)),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });
});
