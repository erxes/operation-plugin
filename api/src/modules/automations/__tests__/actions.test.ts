import { call } from '@orpc/server';
import { describe, expect, it } from 'vite-plus/test';
import { ACTIONS } from '#/core.ts';
import { router } from '#/router.ts';
import { as, memberOf, newOrg } from '#/test/helpers.ts';
import { runAction } from '../actions.ts';

describe('automation actions', () => {
  it('creates a task for the run’s customer once per idempotency key', async () => {
    const lead = memberOf(newOrg(), 'lead');
    const team = await call(router.teams.create, { name: 'Support' }, as(lead));
    const caller = { orgId: lead.orgId, userId: 'automation-owner' };
    const body = {
      input: {
        name: 'Follow up',
        teamId: team.id,
        priority: '2',
        assigneeId: ['agent'],
        targetDate: '',
      },
      context: { subject: { type: 'customer', id: 'cust-9' } },
    };

    const first = await runAction(caller, ACTIONS.taskCreate, 'run-1:step-1', body);
    const retry = await runAction(caller, ACTIONS.taskCreate, 'run-1:step-1', body);

    expect(retry).toEqual(first);

    const { items } = await call(router.tasks.list, { teamId: team.id }, as(lead));

    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      name: 'Follow up',
      priority: 2,
      assigneeId: 'agent',
      customerId: 'cust-9',
      createdBy: 'automation-owner',
      targetDate: null,
    });
  });

  it('creates a project in the team given', async () => {
    const lead = memberOf(newOrg(), 'lead');
    const team = await call(router.teams.create, { name: 'Support' }, as(lead));
    const output = await runAction({ orgId: lead.orgId, userId: 'u' }, ACTIONS.projectCreate, 'k', {
      input: { name: 'Onboarding', teamId: team.id },
    });

    expect(
      await call(router.projects.get, { id: String(output.projectId) }, as(lead)),
    ).toMatchObject({
      name: 'Onboarding',
      teamIds: [team.id],
    });
  });
});
