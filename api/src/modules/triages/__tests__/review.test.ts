import { call } from '@orpc/server';
import { describe, expect, it } from 'vite-plus/test';
import { EVENTS } from '#/events.ts';
import { STATUS_TYPES } from '#/db/schema.ts';
import { router } from '#/router.ts';
import { as, eventsOf, memberOf, newOrg } from '#/test/helpers.ts';

const HOUR = 3_600_000;

/** A support team taking triage, its lead, and a member who sends requests. */
const setup = async () => {
  const lead = memberOf(newOrg(), 'lead');
  const asker = memberOf(lead.orgId, 'asker');

  const team = await call(
    router.teams.create,
    { name: 'Support', memberIds: ['asker'], triageEnabled: true, cycleEnabled: true },
    as(lead),
  );

  const ask = (name: string) => call(router.triages.create, { teamId: team.id, name }, as(asker));

  const inbox = async (input: { snoozed?: boolean; includeDeclined?: boolean } = {}) =>
    (await call(router.triages.list, { teamId: team.id, ...input }, as(lead))).items.map(
      (triage) => triage.name,
    );

  return { lead, asker, team, ask, inbox };
};

describe('triage review', () => {
  it('declines a duplicate: the requester follows the task and hears why', async () => {
    const { lead, asker, team, ask, inbox } = await setup();
    const task = await call(router.tasks.create, { teamId: team.id, name: 'Login loop' }, as(lead));
    const request = await ask('Cannot sign in');

    const declined = await call(
      router.triages.markDuplicate,
      { id: request.id, taskId: task.id },
      as(lead),
    );

    expect(declined).toMatchObject({
      status: STATUS_TYPES.cancelled,
      duplicateOfId: task.id,
      declineReason: 'Duplicate of Login loop',
    });
    expect(await inbox()).toEqual([]);
    expect(await inbox({ includeDeclined: true })).toEqual(['Cannot sign in']);
    expect((await call(router.tasks.subscribers, { id: task.id }, as(lead))).memberIds).toContain(
      asker.userId,
    );

    const [event] = await eventsOf(lead.orgId, EVENTS.triageDeclined);

    expect(event?.payload).toMatchObject({ duplicateOfId: task.id });
    expect(event?.notify).toMatchObject({
      userIds: [asker.userId],
      title: 'Your request Cannot sign in was declined: Duplicate of Login loop',
    });

    await expect(
      call(router.triages.markDuplicate, { id: request.id, taskId: task.id }, as(lead)),
    ).rejects.toThrow('The request is declined already');
    await expect(
      call(router.triages.markDuplicate, { id: (await ask('Other')).id, taskId: 'nope' }, as(lead)),
    ).rejects.toThrow('No such task');
  });

  it('snoozes a request out of the inbox until its time comes', async () => {
    const { lead, ask, inbox } = await setup();
    const request = await ask('Renew the certificate');

    await ask('Printer jam');

    await call(
      router.triages.snooze,
      { id: request.id, until: new Date(Date.now() + 24 * HOUR) },
      as(lead),
    );

    expect(await inbox()).toEqual(['Printer jam']);
    expect(await inbox({ snoozed: true })).toEqual(['Renew the certificate']);

    await call(router.triages.snooze, { id: request.id, until: null }, as(lead));
    expect((await inbox()).toSorted()).toEqual(['Printer jam', 'Renew the certificate']);
    expect(await inbox({ snoozed: true })).toEqual([]);

    await expect(
      call(router.triages.snooze, { id: request.id, until: new Date(Date.now() - HOUR) }, as(lead)),
    ).rejects.toThrow('Snooze until a time still to come');
  });

  it('accepts a request straight into an assignee, project and cycle, telling the requester', async () => {
    const { lead, asker, team, ask } = await setup();

    const project = await call(
      router.projects.create,
      { name: 'Q1', teamIds: [team.id] },
      as(lead),
    );

    const cycle = await call(
      router.cycles.create,
      {
        teamId: team.id,
        name: 'Week 1',
        startDate: new Date(),
        endDate: new Date(Date.now() + 6 * 24 * HOUR),
      },
      as(lead),
    );

    const request = await ask('Export to CSV');

    const task = await call(
      router.triages.accept,
      {
        id: request.id,
        statusType: STATUS_TYPES.unstarted,
        assigneeId: lead.userId,
        projectId: project.id,
        cycleId: cycle.id,
      },
      as(lead),
    );

    expect(task).toMatchObject({
      id: request.id,
      assigneeId: lead.userId,
      projectId: project.id,
      cycleId: cycle.id,
      statusType: STATUS_TYPES.unstarted,
    });

    const [accepted] = await eventsOf(lead.orgId, EVENTS.triageAccepted);

    expect(accepted?.notify).toMatchObject({
      userIds: [asker.userId],
      title: 'Your request Export to CSV was accepted',
    });

    // A project of another team is refused, and the request stays.
    const other = await call(router.teams.create, { name: 'Other' }, as(lead));

    const elsewhere = await call(
      router.projects.create,
      { name: 'Elsewhere', teamIds: [other.id] },
      as(lead),
    );

    const second = await ask('Dark mode');

    await expect(
      call(router.triages.accept, { id: second.id, projectId: elsewhere.id }, as(lead)),
    ).rejects.toThrow("The task's team isn't in the project");
    expect((await call(router.triages.get, { id: second.id }, as(lead))).name).toBe('Dark mode');
  });

  it('tells nobody when the requester reviews their own request', async () => {
    const { lead, team } = await setup();
    const own = await call(router.triages.create, { teamId: team.id, name: 'Mine' }, as(lead));

    await call(router.triages.decline, { id: own.id, reason: 'Not needed' }, as(lead));

    const [event] = await eventsOf(lead.orgId, EVENTS.triageDeclined);

    expect(event?.notify).toBeNull();
  });
});
