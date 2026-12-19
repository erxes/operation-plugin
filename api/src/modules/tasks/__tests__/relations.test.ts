import { call } from '@orpc/server';
import { describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/core.ts';
import { STATUS_TYPES } from '#/db/schema.ts';
import { EVENTS } from '#/events.ts';
import { router } from '#/router.ts';
import { as, eventsOf, memberOf, newOrg } from '#/test/helpers.ts';

const setup = async () => {
  const orgId = newOrg();
  const lead = memberOf(orgId, 'lead');
  const team = await call(router.teams.create, { name: 'Platform' }, as(lead));
  const statuses = await call(router.statuses.list, { teamId: team.id }, as(lead));

  const statusOf = (type: number) => {
    const status = statuses.find((candidate) => candidate.type === type);

    if (!status) throw new Error(`no status of type ${type}`);

    return status;
  };

  const task = (name: string) => call(router.tasks.create, { teamId: team.id, name }, as(lead));

  return { orgId, lead, statusOf, task };
};

describe('task relations', () => {
  it('shows blocks on one side and blocked by on the other, until the blocker closes', async () => {
    const { orgId, lead, statusOf, task } = await setup();
    const api = await task('API');
    const ui = await task('UI');

    await call(router.tasks.relate, { id: ui.id, relatedId: api.id, type: 'blocked_by' }, as(lead));

    expect(await call(router.tasks.relations, { id: api.id }, as(lead))).toMatchObject([
      { type: 'blocks', task: { id: ui.id, name: 'UI' } },
    ]);
    expect(await call(router.tasks.relations, { id: ui.id }, as(lead))).toMatchObject([
      { type: 'blocked_by', task: { id: api.id, name: 'API' } },
    ]);
    expect(await call(router.tasks.summaries, { ids: [ui.id] }, as(lead))).toMatchObject([
      { blockedBy: 1 },
    ]);

    await call(
      router.tasks.update,
      { id: api.id, statusId: statusOf(STATUS_TYPES.completed).id },
      as(lead),
    );

    expect(await call(router.tasks.summaries, { ids: [ui.id] }, as(lead))).toMatchObject([
      { blockedBy: 0 },
    ]);
    expect(
      (await eventsOf(orgId, EVENTS.taskRelated)).map((event) => [event.entity_id, event.summary]),
    ).toEqual([
      [api.id, 'API blocks UI'],
      [ui.id, 'API blocks UI'],
    ]);
  });

  it('keeps one relation per pair: a new one replaces the old', async () => {
    const { lead, task } = await setup();
    const first = await task('First');
    const second = await task('Second');

    await call(
      router.tasks.relate,
      { id: first.id, relatedId: second.id, type: 'related' },
      as(lead),
    );
    await call(
      router.tasks.relate,
      { id: second.id, relatedId: first.id, type: 'blocks' },
      as(lead),
    );

    expect(await call(router.tasks.relations, { id: first.id }, as(lead))).toMatchObject([
      { type: 'blocked_by', task: { id: second.id } },
    ]);
  });

  it('cancels a task marked as a duplicate', async () => {
    const { lead, statusOf, task } = await setup();
    const original = await task('Login fails');
    const copy = await task('Cannot log in');

    const relations = await call(
      router.tasks.relate,
      { id: copy.id, relatedId: original.id, type: 'duplicate' },
      as(lead),
    );

    expect(relations).toMatchObject([{ type: 'duplicate', task: { id: original.id } }]);
    expect((await call(router.tasks.get, { id: copy.id }, as(lead))).statusId).toBe(
      statusOf(STATUS_TYPES.cancelled).id,
    );
    expect(await call(router.tasks.relations, { id: original.id }, as(lead))).toMatchObject([
      { type: 'duplicated_by', task: { id: copy.id } },
    ]);
  });

  it('removes a relation from either side', async () => {
    const { orgId, lead, task } = await setup();
    const first = await task('First');
    const second = await task('Second');

    const [relation] = await call(
      router.tasks.relate,
      { id: first.id, relatedId: second.id, type: 'related' },
      as(lead),
    );

    if (!relation) throw new Error('no relation');

    expect(
      await call(router.tasks.unrelate, { id: second.id, relationId: relation.id }, as(lead)),
    ).toEqual([]);
    expect(await call(router.tasks.relations, { id: first.id }, as(lead))).toEqual([]);
    expect(await eventsOf(orgId, EVENTS.taskUnrelated)).toHaveLength(2);
  });

  it('refuses a task related to itself, strangers and members without the permission', async () => {
    const { orgId, lead, task } = await setup();
    const first = await task('First');
    const second = await task('Second');

    await expect(
      call(router.tasks.relate, { id: first.id, relatedId: first.id, type: 'related' }, as(lead)),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(
      call(
        router.tasks.relate,
        { id: first.id, relatedId: second.id, type: 'related' },
        as(memberOf(newOrg())),
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(
      call(
        router.tasks.relate,
        { id: first.id, relatedId: second.id, type: 'related' },
        as(memberOf(orgId, 'reader', [PERMISSIONS.taskView])),
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});
