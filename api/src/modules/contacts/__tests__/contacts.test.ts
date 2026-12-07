import type { DeliveredEvent } from '@erxes/plugin-sdk';
import { call } from '@orpc/server';
import { describe, expect, it } from 'vite-plus/test';
import { router } from '#/router.ts';
import { as, memberOf, newOrg } from '#/test/helpers.ts';
import { applyContactEvent } from '../contacts.ts';

/** A list's names, in name order. */
const names = (items: { name: string }[]) => items.map((each) => each.name).toSorted();

/** An event as core delivers it to `/api/events`. */
const delivered = (
  orgId: string,
  type: string,
  subject: { type: 'customer' | 'company'; id: string },
  payload: Record<string, unknown> = {},
): DeliveredEvent => {
  const now = new Date().toISOString();

  return {
    id: `event-${type}`,
    type,
    organizationId: orgId,
    createdAt: now,
    data: {
      id: `event-${type}`,
      source: 'core',
      type,
      version: 1,
      payload,
      summary: null,
      link: null,
      occurredAt: now,
      createdAt: now,
      subjectType: subject.type,
      subjectId: subject.id,
      entityType: null,
      entityId: null,
      actorType: 'system',
      actorId: null,
    },
  };
};

describe('contact events', () => {
  it('moves merged customers’ records to the one kept, and clears a deleted company', async () => {
    const lead = memberOf(newOrg(), 'lead');
    const team = await call(router.teams.create, { name: 'Sales' }, as(lead));

    const task = await call(
      router.tasks.create,
      { teamId: team.id, name: 'Call back', customerId: 'dup-1', companyId: 'acme' },
      as(lead),
    );

    const project = await call(
      router.projects.create,
      { name: 'Rollout', teamIds: [team.id], customerId: 'dup-2' },
      as(lead),
    );

    expect(
      await applyContactEvent(
        delivered(
          lead.orgId,
          'core.customer.merged',
          { type: 'customer', id: 'kept' },
          { mergedIds: ['dup-1', 'dup-2'] },
        ),
      ),
    ).toBe(2);
    await applyContactEvent(
      delivered(lead.orgId, 'core.company.deleted', { type: 'company', id: 'acme' }),
    );

    expect(await call(router.tasks.get, { id: task.id }, as(lead))).toMatchObject({
      customerId: 'kept',
      companyId: null,
    });
    expect(await call(router.projects.get, { id: project.id }, as(lead))).toMatchObject({
      customerId: 'kept',
    });
  });

  it('changes only the event’s organisation', async () => {
    const lead = memberOf(newOrg(), 'lead');
    const team = await call(router.teams.create, { name: 'Sales' }, as(lead));

    const task = await call(
      router.tasks.create,
      { teamId: team.id, name: 'Call back', customerId: 'shared-id' },
      as(lead),
    );

    expect(
      await applyContactEvent(
        delivered(newOrg(), 'core.customer.deleted', { type: 'customer', id: 'shared-id' }),
      ),
    ).toBe(0);
    expect(await call(router.tasks.get, { id: task.id }, as(lead))).toMatchObject({
      customerId: 'shared-id',
    });
  });

  it('lists a customer’s or company’s tasks and projects, for their tabs', async () => {
    const lead = memberOf(newOrg(), 'lead');
    const team = await call(router.teams.create, { name: 'Sales' }, as(lead));

    const task = (customerId: string | null, companyId: string | null, name: string) =>
      call(router.tasks.create, { teamId: team.id, name, customerId, companyId }, as(lead));

    await task('ann', null, 'For Ann');
    await task(null, 'acme', 'For Acme');
    await task('bob', null, 'For Bob');
    await call(
      router.projects.create,
      { name: 'Acme rollout', teamIds: [team.id], companyId: 'acme' },
      as(lead),
    );

    const tasks = await call(
      router.tasks.list,
      { customerIds: ['ann'], companyIds: ['acme'] },
      as(lead),
    );

    expect(tasks.items.map((each) => each.name).toSorted()).toEqual(['For Acme', 'For Ann']);
    expect(
      (await call(router.tasks.list, { customerIds: [], companyIds: [] }, as(lead))).items,
    ).toEqual([]);

    const projects = await call(
      router.projects.list,
      { customerIds: ['ann'], companyIds: ['acme'] },
      as(lead),
    );

    expect(projects.items.map((each) => each.name)).toEqual(['Acme rollout']);
  });

  it('lists what is not linked to a customer or company yet, for their Connect panel', async () => {
    const lead = memberOf(newOrg(), 'lead');
    const team = await call(router.teams.create, { name: 'Sales' }, as(lead));

    const task = (customerId: string | null, companyId: string | null, name: string) =>
      call(router.tasks.create, { teamId: team.id, name, customerId, companyId }, as(lead));

    await task('ann', null, 'For Ann');
    await task('bob', 'acme', 'For Bob at Acme');
    await task(null, null, 'For nobody');

    const project = (customerId: string | null, name: string) =>
      call(router.projects.create, { name, teamIds: [team.id], customerId }, as(lead));

    await project('ann', 'Ann rollout');
    await project(null, 'Open rollout');

    expect(
      names((await call(router.tasks.list, { excludeCustomerId: 'ann' }, as(lead))).items),
    ).toEqual(['For Bob at Acme', 'For nobody']);
    expect(
      names((await call(router.tasks.list, { excludeCompanyId: 'acme' }, as(lead))).items),
    ).toEqual(['For Ann', 'For nobody']);
    expect(
      names((await call(router.projects.list, { excludeCustomerId: 'ann' }, as(lead))).items),
    ).toEqual(['Open rollout']);
  });
});
