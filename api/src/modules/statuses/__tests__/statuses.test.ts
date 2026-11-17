import { call } from '@orpc/server';
import { describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/core.ts';
import { STATUS_TYPES } from '#/db/schema.ts';
import { router } from '#/router.ts';
import { as, memberOf, newOrg } from '#/test/helpers.ts';

const setup = async () => {
  const lead = memberOf(newOrg(), 'lead');
  const team = await call(router.teams.create, { name: 'Support' }, as(lead));

  return { lead, team };
};

describe('statuses', () => {
  it('gives a new team a status of each workflow type, listed by type', async () => {
    const { lead, team } = await setup();

    const types = (await call(router.statuses.list, { teamId: team.id }, as(lead))).map(
      (status) => status.type,
    );

    // Triage requests aren't tasks, so no status of that type.
    const workflow = Object.values(STATUS_TYPES).filter((type) => type !== STATUS_TYPES.triage);

    expect(new Set(types)).toEqual(new Set(workflow));
    expect(types).toEqual(types.toSorted((a, b) => a - b));
  });

  it('adds a status after the last of its type', async () => {
    const { lead, team } = await setup();

    const review = await call(
      router.statuses.create,
      { teamId: team.id, name: 'In review', color: '#3b82f6', type: STATUS_TYPES.started },
      as(lead),
    );

    const started = await call(
      router.statuses.list,
      { teamId: team.id, type: STATUS_TYPES.started },
      as(lead),
    );

    expect(started.at(-1)).toMatchObject({ id: review.id, name: 'In review' });
    expect(review.order).toBe(started.length - 1);
  });

  it('moves its tasks along when a status changes type', async () => {
    const { lead, team } = await setup();

    const review = await call(
      router.statuses.create,
      { teamId: team.id, name: 'In review', color: '#3b82f6', type: STATUS_TYPES.started },
      as(lead),
    );

    const task = await call(
      router.tasks.create,
      { teamId: team.id, name: 'Reply', statusId: review.id },
      as(lead),
    );

    await call(router.statuses.update, { id: review.id, type: STATUS_TYPES.completed }, as(lead));

    expect(await call(router.tasks.get, { id: task.id }, as(lead))).toMatchObject({
      statusType: STATUS_TYPES.completed,
    });
  });

  it('removes only a status no task uses', async () => {
    const { lead, team } = await setup();

    const review = await call(
      router.statuses.create,
      { teamId: team.id, name: 'In review', color: '#3b82f6', type: STATUS_TYPES.started },
      as(lead),
    );

    const task = await call(
      router.tasks.create,
      { teamId: team.id, name: 'Reply', statusId: review.id },
      as(lead),
    );

    await expect(call(router.statuses.remove, { id: review.id }, as(lead))).rejects.toMatchObject({
      code: 'CONFLICT',
    });

    await call(router.tasks.remove, { id: task.id }, as(lead));
    await call(router.statuses.remove, { id: review.id }, as(lead));

    expect(
      (await call(router.statuses.list, { teamId: team.id }, as(lead))).map((status) => status.id),
    ).not.toContain(review.id);
  });

  it('keeps at least one status of each type', async () => {
    const { lead, team } = await setup();

    const [todo] = await call(
      router.statuses.list,
      { teamId: team.id, type: STATUS_TYPES.unstarted },
      as(lead),
    );

    const id = todo?.id ?? '';

    await expect(call(router.statuses.remove, { id }, as(lead))).rejects.toMatchObject({
      code: 'CONFLICT',
    });
    await expect(
      call(router.statuses.update, { id, type: STATUS_TYPES.started }, as(lead)),
    ).rejects.toMatchObject({ code: 'CONFLICT' });

    // With a second to-do status, either can go, and new tasks land in the one left.
    const next = await call(
      router.statuses.create,
      { teamId: team.id, name: 'Next up', color: '#3b82f6', type: STATUS_TYPES.unstarted },
      as(lead),
    );

    await call(router.statuses.remove, { id }, as(lead));

    expect(
      await call(router.tasks.create, { teamId: team.id, name: 'Reply' }, as(lead)),
    ).toMatchObject({ statusId: next.id });
  });

  it('needs the status permission to change, and hides other organisations’', async () => {
    const { lead, team } = await setup();
    const member = memberOf(lead.orgId, 'member', [PERMISSIONS.taskUpdate]);
    const [first] = await call(router.statuses.list, { teamId: team.id }, as(lead));

    await expect(
      call(router.statuses.update, { id: first?.id ?? '', name: 'Renamed' }, as(member)),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(await call(router.statuses.list, { teamId: team.id }, as(memberOf(newOrg())))).toEqual(
      [],
    );
    await expect(
      call(router.statuses.remove, { id: first?.id ?? '' }, as(memberOf(newOrg()))),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('reorders a type’s statuses, refusing a list that misses one', async () => {
    const { lead, team } = await setup();
    const type = STATUS_TYPES.started;

    const review = await call(
      router.statuses.create,
      { teamId: team.id, name: 'In review', color: '#3b82f6', type },
      as(lead),
    );

    const before = await call(router.statuses.list, { teamId: team.id, type }, as(lead));
    const ids = before.map((status) => status.id).toReversed();

    const after = await call(router.statuses.reorder, { teamId: team.id, type, ids }, as(lead));

    expect(after.map((status) => status.id)).toEqual(ids);
    expect(
      (await call(router.statuses.list, { teamId: team.id, type }, as(lead))).map(
        (status) => status.id,
      ),
    ).toEqual(ids);
    await expect(
      call(router.statuses.reorder, { teamId: team.id, type, ids: [review.id] }, as(lead)),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
    // Every status once: a repeated id in place of another is refused too.
    await expect(
      call(router.statuses.reorder, { teamId: team.id, type, ids: [review.id, ...ids] }, as(lead)),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
    await expect(
      call(
        router.statuses.reorder,
        { teamId: team.id, type, ids },
        as(memberOf(lead.orgId, 'viewer', [])),
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(
      call(router.statuses.reorder, { teamId: team.id, type, ids }, as(memberOf(newOrg()))),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
  });
});
