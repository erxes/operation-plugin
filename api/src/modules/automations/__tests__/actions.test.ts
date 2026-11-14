import { call } from '@orpc/server';
import { describe, expect, it } from 'vite-plus/test';
import { ACTIONS } from '../manifest.ts';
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

  it('creates a project in the teams given, with the old action’s fields', async () => {
    const lead = memberOf(newOrg(), 'lead');
    const caller = { orgId: lead.orgId, userId: 'u' };

    const [web, ops] = await Promise.all(
      ['Web', 'Ops'].map((name) => call(router.teams.create, { name }, as(lead))),
    );

    const output = await runAction(caller, ACTIONS.projectCreate, 'k', {
      input: {
        name: 'Onboarding',
        teamIds: `${web?.id}, ${ops?.id}`,
        status: '1',
        priority: '2',
        memberIds: ['a', 'b'],
        leadId: ['a'],
        startDate: '2027-02-01',
      },
    });

    expect(output).toMatchObject({ name: 'Onboarding', status: 1, priority: 2, leadId: 'a' });
    expect(
      await call(router.projects.get, { id: String(output.projectId) }, as(lead)),
    ).toMatchObject({
      teamIds: [web?.id, ops?.id],
      memberIds: ['a', 'b'],
      startDate: new Date('2027-02-01'),
    });
  });

  it('changes a task’s and a project’s fields, leaving empty ones as they are', async () => {
    const lead = memberOf(newOrg(), 'lead');
    const caller = { orgId: lead.orgId, userId: 'u' };
    const team = await call(router.teams.create, { name: 'Support' }, as(lead));

    const project = await call(
      router.projects.create,
      { name: 'Help', teamIds: [team.id] },
      as(lead),
    );

    const task = await call(
      router.tasks.create,
      { teamId: team.id, name: 'Reply', priority: 3 },
      as(lead),
    );

    const output = await runAction(caller, ACTIONS.taskUpdate, 't', {
      input: { taskId: task.id, projectId: project.id, estimatePoint: '5', priority: '' },
    });

    expect(output).toMatchObject({ taskId: task.id, projectId: project.id });
    expect(await call(router.tasks.get, { id: task.id }, as(lead))).toMatchObject({
      estimatePoint: 5,
      priority: 3,
    });

    await runAction(caller, ACTIONS.projectUpdate, 'p', {
      input: { projectId: project.id, status: '4', name: '' },
    });

    expect(await call(router.projects.get, { id: project.id }, as(lead))).toMatchObject({
      name: 'Help',
      status: 4,
    });
  });
});
