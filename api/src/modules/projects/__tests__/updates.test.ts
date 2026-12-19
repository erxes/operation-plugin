import { call } from '@orpc/server';
import { describe, expect, it } from 'vite-plus/test';
import { PROJECT_STATUSES } from '#/db/projectStatus.ts';
import { EVENTS } from '#/events.ts';
import { router } from '#/router.ts';
import { as, eventsOf, memberOf, newOrg } from '#/test/helpers.ts';
import { remindUpdates } from '../updates.ts';

const DAY = 86_400_000;

/** A started project led by the lead, with the dev as a member. */
const setup = async () => {
  const lead = memberOf(newOrg(), 'lead');
  const dev = memberOf(lead.orgId, 'dev');
  const team = await call(router.teams.create, { name: 'Web' }, as(lead));

  const project = await call(
    router.projects.create,
    {
      name: 'Launch',
      teamIds: [team.id],
      status: PROJECT_STATUSES.started,
      leadId: lead.userId,
      memberIds: [dev.userId],
    },
    as(lead),
  );

  return { lead, dev, team, project };
};

describe('project updates', () => {
  it("sets the project's health from the latest update and tells the others", async () => {
    const { lead, dev, project } = await setup();

    expect(project.health).toBeNull();

    const first = await call(
      router.projects.postUpdate,
      { projectId: project.id, health: 'onTrack', body: 'Design done' },
      as(dev),
    );

    await call(
      router.projects.postUpdate,
      { projectId: project.id, health: 'atRisk', body: 'API slipping' },
      as(lead),
    );

    const after = await call(router.projects.get, { id: project.id }, as(lead));

    expect(after.health).toBe('atRisk');
    expect(after.healthUpdatedAt).not.toBeNull();
    expect(after.updatedAt).toEqual(project.updatedAt);

    const updates = await call(router.projects.updates, { projectId: project.id }, as(lead));

    expect(updates.map((update) => update.body)).toEqual(['API slipping', 'Design done']);
    expect(updates[1]?.id).toBe(first.id);

    const posted = await eventsOf(lead.orgId, EVENTS.projectUpdatePosted);

    expect(posted.map((event) => event.notify?.userIds)).toEqual([[lead.userId], [dev.userId]]);
    expect(posted[1]?.summary).toBe('Launch is at risk');
  });

  it('lets only the author change or delete an update, and health follows', async () => {
    const { lead, dev, project } = await setup();

    await call(
      router.projects.postUpdate,
      { projectId: project.id, health: 'onTrack', body: 'Fine' },
      as(lead),
    );

    const late = await call(
      router.projects.postUpdate,
      { projectId: project.id, health: 'offTrack', body: 'Blocked' },
      as(dev),
    );

    await expect(
      call(router.projects.editUpdate, { id: late.id, health: 'onTrack' }, as(lead)),
    ).rejects.toThrow('Only its author can change an update');
    await expect(call(router.projects.removeUpdate, { id: late.id }, as(lead))).rejects.toThrow(
      'Only its author can change an update',
    );

    await call(router.projects.editUpdate, { id: late.id, health: 'atRisk' }, as(dev));
    expect((await call(router.projects.get, { id: project.id }, as(lead))).health).toBe('atRisk');

    await call(router.projects.removeUpdate, { id: late.id }, as(dev));
    expect((await call(router.projects.get, { id: project.id }, as(lead))).health).toBe('onTrack');
  });

  it('refuses an update on a project that does not exist or an empty body', async () => {
    const { lead, project } = await setup();

    await expect(
      call(
        router.projects.postUpdate,
        { projectId: 'nope', health: 'onTrack', body: 'Hi' },
        as(lead),
      ),
    ).rejects.toThrow(/project/);
    await expect(
      call(
        router.projects.postUpdate,
        { projectId: project.id, health: 'onTrack', body: '   ' },
        as(lead),
      ),
    ).rejects.toThrow('Input validation failed');
  });

  it('reminds the lead of a started project after a week without an update', async () => {
    const { lead, team, project } = await setup();

    // Not started or without a lead: no reminder.
    await call(
      router.projects.create,
      { name: 'Paused', teamIds: [team.id], status: PROJECT_STATUSES.paused, leadId: lead.userId },
      as(lead),
    );
    await call(
      router.projects.create,
      { name: 'Unled', teamIds: [team.id], status: PROJECT_STATUSES.started },
      as(lead),
    );

    expect(await remindUpdates(lead.orgId)).toBe(0);
    expect(await remindUpdates(lead.orgId, new Date(Date.now() + 8 * DAY))).toBe(1);

    const [due] = await eventsOf(lead.orgId, EVENTS.projectUpdateDue);

    expect(due?.entity_id).toBe(project.id);
    expect(due?.notify).toMatchObject({
      userIds: [lead.userId],
      title: 'Post an update on Launch',
    });

    await call(
      router.projects.postUpdate,
      { projectId: project.id, health: 'onTrack', body: 'Still fine' },
      as(lead),
    );

    expect(await remindUpdates(lead.orgId, new Date(Date.now() + 6 * DAY))).toBe(0);
    expect(await remindUpdates(lead.orgId, new Date(Date.now() + 8 * DAY))).toBe(1);
  });
});

describe('project statuses', () => {
  it('sorts in progress, paused, planned, backlog, completed, cancelled and filters by health', async () => {
    const lead = memberOf(newOrg(), 'lead');
    const team = await call(router.teams.create, { name: 'Web' }, as(lead));
    const order = ['backlog', 'cancelled', 'planned', 'completed', 'paused', 'started'] as const;
    const made: Record<string, string> = {};

    for (const status of order) {
      const project = await call(
        router.projects.create,
        { name: status, teamIds: [team.id], status: PROJECT_STATUSES[status] },
        as(lead),
      );

      made[status] = project.id;
    }

    const page = await call(router.projects.list, {}, as(lead));

    expect(page.items.map((project) => project.name)).toEqual([
      'started',
      'paused',
      'planned',
      'backlog',
      'completed',
      'cancelled',
    ]);

    const active = await call(router.projects.list, { active: true }, as(lead));

    expect(active.items.map((project) => project.name)).toEqual([
      'started',
      'paused',
      'planned',
      'backlog',
    ]);

    await call(
      router.projects.postUpdate,
      { projectId: made.paused ?? '', health: 'offTrack', body: 'Waiting on legal' },
      as(lead),
    );

    const offTrack = await call(
      router.projects.list,
      {
        filter: JSON.stringify({
          match: 'all',
          rules: [{ path: 'subject.health', op: 'in', value: ['offTrack'] }],
        }),
      },
      as(lead),
    );

    expect(offTrack.items.map((project) => project.name)).toEqual(['paused']);
  });
});
