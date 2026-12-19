import { call } from '@orpc/server';
import { describe, expect, it } from 'vite-plus/test';
import { EVENTS } from '#/events.ts';
import { ESTIMATE_TYPES, STATUS_TYPES } from '#/db/schema.ts';
import { router } from '#/router.ts';
import { as, eventsOf, memberOf, newOrg } from '#/test/helpers.ts';

describe('teams', () => {
  it('starts a team with its creator, the members given and the default statuses', async () => {
    const orgId = newOrg();
    const lead = memberOf(orgId, 'lead');

    const team = await call(
      router.teams.create,
      { name: 'Ops', memberIds: ['a', 'lead'] },
      as(lead),
    );

    expect((await call(router.teams.get, { id: team.id }, as(lead))).memberIds.toSorted()).toEqual([
      'a',
      'lead',
    ]);
    expect(
      (await call(router.statuses.list, { teamId: team.id }, as(lead))).map(
        (status) => status.type,
      ),
    ).toEqual([1, 2, 3, 4, 5]);

    const [added] = await eventsOf(orgId, EVENTS.teamMemberAdded);

    expect(added?.notify?.userIds).toEqual(['a']);
  });

  it('names its default statuses in the creator’s language when given', async () => {
    const lead = memberOf(newOrg(), 'lead');

    const team = await call(
      router.teams.create,
      {
        name: 'Ops',
        statusNames: [
          { type: STATUS_TYPES.unstarted, name: 'Хийх' },
          { type: STATUS_TYPES.completed, name: 'Дууссан' },
        ],
      },
      as(lead),
    );

    expect(
      (await call(router.statuses.list, { teamId: team.id }, as(lead))).map((status) => [
        status.type,
        status.name,
      ]),
    ).toEqual([
      [STATUS_TYPES.started, 'In progress'],
      [STATUS_TYPES.unstarted, 'Хийх'],
      [STATUS_TYPES.backlog, 'Backlog'],
      [STATUS_TYPES.completed, 'Дууссан'],
      [STATUS_TYPES.cancelled, 'Cancelled'],
    ]);
  });

  it('lists the member’s own teams and those taking triage', async () => {
    const orgId = newOrg();
    const lead = memberOf(orgId, 'lead');
    const mine = await call(router.teams.create, { name: 'Mine', triageEnabled: true }, as(lead));

    await call(router.teams.create, { name: 'Theirs' }, as(memberOf(orgId, 'other')));

    expect(
      (await call(router.teams.list, { mine: true }, as(lead))).map((team) => team.id),
    ).toEqual([mine.id]);
    expect(
      (await call(router.teams.list, { triageEnabled: true }, as(lead))).map((team) => team.id),
    ).toEqual([mine.id]);
    expect(await call(router.teams.list, {}, as(lead))).toHaveLength(2);
  });

  it('sets members exactly, notifying only those new to the team', async () => {
    const orgId = newOrg();
    const lead = memberOf(orgId, 'lead');
    const team = await call(router.teams.create, { name: 'Ops', memberIds: ['a'] }, as(lead));

    await call(router.teams.setMembers, { id: team.id, memberIds: ['lead', 'b'] }, as(lead));

    expect((await call(router.teams.get, { id: team.id }, as(lead))).memberIds.toSorted()).toEqual([
      'b',
      'lead',
    ]);
    expect(
      (await eventsOf(orgId, EVENTS.teamMemberAdded)).map((event) => event.notify?.userIds),
    ).toEqual([['a'], ['b']]);
  });

  it('clears estimates when the team stops using them', async () => {
    const lead = memberOf(newOrg(), 'lead');

    const team = await call(
      router.teams.create,
      { name: 'Ops', estimateType: ESTIMATE_TYPES.fibonacci },
      as(lead),
    );

    const task = await call(
      router.tasks.create,
      { teamId: team.id, name: 'x', estimatePoint: 3 },
      as(lead),
    );

    await call(
      router.teams.update,
      { id: team.id, estimateType: ESTIMATE_TYPES.notInUse },
      as(lead),
    );

    expect((await call(router.tasks.get, { id: task.id }, as(lead))).estimatePoint).toBeNull();
  });

  it('takes its tasks along when deleted, and drops out of shared projects', async () => {
    const lead = memberOf(newOrg(), 'lead');
    const team = await call(router.teams.create, { name: 'Gone' }, as(lead));
    const stays = await call(router.teams.create, { name: 'Stays' }, as(lead));
    const solo = await call(router.projects.create, { name: 'Solo', teamIds: [team.id] }, as(lead));

    const shared = await call(
      router.projects.create,
      { name: 'Shared', teamIds: [team.id, stays.id] },
      as(lead),
    );

    const task = await call(
      router.tasks.create,
      { teamId: team.id, name: 'x', projectId: shared.id },
      as(lead),
    );

    await call(router.teams.remove, { id: team.id }, as(lead));

    await expect(call(router.tasks.get, { id: task.id }, as(lead))).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await expect(call(router.projects.get, { id: solo.id }, as(lead))).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    expect((await call(router.projects.get, { id: shared.id }, as(lead))).teamIds).toEqual([
      stays.id,
    ]);
  });

  it('refuses to delete a status in use', async () => {
    const lead = memberOf(newOrg(), 'lead');
    const team = await call(router.teams.create, { name: 'Ops' }, as(lead));
    const task = await call(router.tasks.create, { teamId: team.id, name: 'x' }, as(lead));

    await expect(
      call(router.statuses.remove, { id: task.statusId }, as(lead)),
    ).rejects.toMatchObject({ code: 'CONFLICT' });

    const added = await call(
      router.statuses.create,
      { teamId: team.id, name: 'Review', color: '#123456', type: 1 },
      as(lead),
    );

    expect(added.order).toBe(1);
    await call(router.statuses.remove, { id: added.id }, as(lead));
  });

  it('deleting a team takes its tasks and only-team projects, and leaves shared ones', async () => {
    const lead = memberOf(newOrg(), 'lead');
    const team = await call(router.teams.create, { name: 'Gone' }, as(lead));
    const other = await call(router.teams.create, { name: 'Stays' }, as(lead));
    const task = await call(router.tasks.create, { teamId: team.id, name: 'Old' }, as(lead));
    const solo = await call(router.projects.create, { name: 'Solo', teamIds: [team.id] }, as(lead));

    const shared = await call(
      router.projects.create,
      { name: 'Shared', teamIds: [team.id, other.id] },
      as(lead),
    );

    await call(router.teams.remove, { id: team.id }, as(lead));

    await expect(call(router.tasks.get, { id: task.id }, as(lead))).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await expect(call(router.projects.get, { id: solo.id }, as(lead))).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    expect(await call(router.projects.get, { id: shared.id }, as(lead))).toMatchObject({
      teamIds: [other.id],
    });
  });
});
