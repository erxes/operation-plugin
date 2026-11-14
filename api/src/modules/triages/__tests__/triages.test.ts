import { call } from '@orpc/server';
import { describe, expect, it } from 'vite-plus/test';
import { EVENTS } from '#/core.ts';
import { STATUS_TYPES } from '#/db/schema.ts';
import { router } from '#/router.ts';
import { as, eventsOf, memberOf, newOrg } from '#/test/helpers.ts';

const setup = async () => {
  const orgId = newOrg();
  const lead = memberOf(orgId, 'lead');

  const team = await call(
    router.teams.create,
    { name: 'Support', memberIds: ['agent'], triageEnabled: true },
    as(lead),
  );

  return { orgId, lead, team };
};

describe('triage', () => {
  it('only reaches teams that take triage, and notifies the rest of the team', async () => {
    const { orgId, lead, team } = await setup();
    const closed = await call(router.teams.create, { name: 'Closed' }, as(lead));

    await expect(
      call(router.triages.create, { teamId: closed.id, name: 'x' }, as(lead)),
    ).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });

    const triage = await call(
      router.triages.create,
      { teamId: team.id, name: 'Printer jam', customerId: 'c1' },
      as(lead),
    );

    expect(triage).toMatchObject({ number: 1, status: STATUS_TYPES.triage, createdBy: 'lead' });

    const [event] = await eventsOf(orgId, EVENTS.triageCreated);

    expect(event).toMatchObject({ subject_type: 'customer', subject_id: 'c1' });
    expect(event?.notify?.userIds).toEqual(['agent']);
  });

  it('accepts a request as a task with the same id, keeping who asked and the reason', async () => {
    const { lead, team } = await setup();
    const asker = memberOf(lead.orgId, 'asker');

    const triage = await call(
      router.triages.create,
      { teamId: team.id, name: 'Broken link', tagIds: ['t'] },
      as(asker),
    );

    const task = await call(
      router.triages.accept,
      { id: triage.id, reason: 'Reproduced it' },
      as(lead),
    );

    const backlog = (
      await call(router.statuses.list, { teamId: team.id, type: STATUS_TYPES.backlog }, as(lead))
    )[0];

    expect(task).toMatchObject({
      id: triage.id,
      createdBy: 'asker',
      statusId: backlog?.id,
      tagIds: ['t'],
    });
    expect(
      (await call(router.notes.list, { contentId: task.id }, as(lead))).map((note) => note.content),
    ).toEqual(['Reproduced it']);
    expect(
      (await call(router.activities.list, { contentId: task.id }, as(lead))).items.map(
        (entry) => entry.module,
      ),
    ).toEqual(['NOTE', 'TRIAGE_ACCEPTANCE']);
    await expect(call(router.triages.get, { id: triage.id }, as(lead))).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('hides declined requests unless asked', async () => {
    const { lead, team } = await setup();
    const triage = await call(router.triages.create, { teamId: team.id, name: 'Spam' }, as(lead));

    await call(router.triages.decline, { id: triage.id }, as(lead));

    expect((await call(router.triages.list, { teamId: team.id }, as(lead))).items).toEqual([]);
    expect(
      (await call(router.triages.list, { teamId: team.id, includeDeclined: true }, as(lead))).items,
    ).toHaveLength(1);
  });
});
