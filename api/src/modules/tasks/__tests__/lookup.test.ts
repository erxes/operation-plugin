import { call } from '@orpc/server';
import { describe, expect, it } from 'vite-plus/test';
import { router } from '#/router.ts';
import { as, memberOf, newOrg } from '#/test/helpers.ts';

const setup = async () => {
  const orgId = newOrg();
  const lead = memberOf(orgId, 'lead');
  const team = await call(router.teams.create, { name: 'Platform' }, as(lead));
  const billing = await call(router.tasks.create, { teamId: team.id, name: 'Billing' }, as(lead));
  const login = await call(router.tasks.create, { teamId: team.id, name: 'Login' }, as(lead));

  return { orgId, lead, billing, login };
};

describe('tasks by id', () => {
  it('returns the tasks asked for and leaves out ids that are gone', async () => {
    const { lead, billing, login } = await setup();

    await call(router.tasks.remove, { id: login.id }, as(lead));

    const found = await call(router.tasks.byIds, { ids: [billing.id, login.id] }, as(lead));

    expect(found.map((task) => task.name)).toEqual(['Billing']);
  });

  it("doesn't show another organisation's tasks", async () => {
    const { billing } = await setup();
    const stranger = memberOf(newOrg(), 'stranger');

    expect(await call(router.tasks.byIds, { ids: [billing.id] }, as(stranger))).toEqual([]);
  });

  it('refuses a member who may not see tasks', async () => {
    const { orgId, billing } = await setup();
    const guest = memberOf(orgId, 'guest', []);

    await expect(call(router.tasks.byIds, { ids: [billing.id] }, as(guest))).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });
});
