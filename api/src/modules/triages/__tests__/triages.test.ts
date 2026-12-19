import { call } from '@orpc/server';
import { describe, expect, it } from 'vite-plus/test';
import { TIMELINES } from '#/core.ts';
import { EVENTS } from '#/events.ts';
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
    const { orgId, lead, team } = await setup();
    const asker = memberOf(lead.orgId, 'asker');

    const tag = await call(router.tags.create, { name: 'Links' }, as(lead));

    const triage = await call(
      router.triages.create,
      { teamId: team.id, name: 'Broken link', tagIds: [tag.id] },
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
      tagIds: [tag.id],
    });
    expect((await eventsOf(orgId, EVENTS.triageAccepted))[0]).toMatchObject({
      entity_type: TIMELINES.task,
      entity_id: task.id,
      summary: 'Accepted the request: Reproduced it',
    });
    await expect(call(router.triages.get, { id: triage.id }, as(lead))).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('declines with a reason and hides declined requests unless asked', async () => {
    const { lead, team } = await setup();
    const triage = await call(router.triages.create, { teamId: team.id, name: 'Spam' }, as(lead));

    await expect(
      call(router.triages.decline, { id: triage.id, reason: ' ' }, as(lead)),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });

    await call(router.triages.decline, { id: triage.id, reason: 'Not ours' }, as(lead));

    await expect(
      call(router.triages.decline, { id: triage.id, reason: 'Again' }, as(lead)),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });

    expect((await call(router.triages.list, { teamId: team.id }, as(lead))).items).toEqual([]);
    expect(
      (await call(router.triages.list, { teamId: team.id, includeDeclined: true }, as(lead))).items,
    ).toMatchObject([{ status: STATUS_TYPES.cancelled, declineReason: 'Not ours' }]);
  });

  it('accepts into a status the team picked, and only the team’s own', async () => {
    const { lead, team } = await setup();
    const other = await call(router.teams.create, { name: 'Other' }, as(lead));
    const triage = await call(router.triages.create, { teamId: team.id, name: 'Crash' }, as(lead));

    const [started] = await call(
      router.statuses.list,
      { teamId: team.id, type: STATUS_TYPES.started },
      as(lead),
    );

    const [foreign] = await call(router.statuses.list, { teamId: other.id }, as(lead));

    await expect(
      call(router.triages.accept, { id: triage.id, statusId: foreign?.id }, as(lead)),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });

    const task = await call(
      router.triages.accept,
      { id: triage.id, statusId: started?.id },
      as(lead),
    );

    expect(task).toMatchObject({ statusId: started?.id, statusType: STATUS_TYPES.started });
  });

  it("narrows the list by the filter bar's rules, and refuses a field it hasn't", async () => {
    const { lead, team } = await setup();
    const asker = memberOf(lead.orgId, 'asker');

    const web = await call(router.tags.create, { name: 'web' }, as(lead));

    const urgent = await call(
      router.triages.create,
      { teamId: team.id, name: 'Site down', priority: 1, tagIds: [web.id], customerId: 'cust-1' },
      as(asker),
    );

    await call(router.triages.create, { teamId: team.id, name: 'Typo', priority: 4 }, as(lead));

    const names = async (rule: { path: string; op: string; value?: unknown }, member = lead) =>
      (
        await call(
          router.triages.list,
          { teamId: team.id, filter: JSON.stringify({ match: 'all', rules: [rule] }) },
          as(member),
        )
      ).items.map((triage) => triage.id);

    expect(await names({ path: 'subject.priority', op: 'in', value: ['1'] })).toEqual([urgent.id]);
    expect(await names({ path: 'subject.tagIds', op: 'in', value: [web.id] })).toEqual([urgent.id]);
    expect(await names({ path: 'subject.customerId', op: 'in', value: ['cust-1'] })).toEqual([
      urgent.id,
    ]);
    // "me" is the member asking.
    expect(await names({ path: 'subject.createdBy', op: 'in', value: ['me'] }, asker)).toEqual([
      urgent.id,
    ]);
    // The bar's count is of every match, not of the page.
    expect(
      await call(
        router.triages.list,
        { teamId: team.id, limit: 1, filter: JSON.stringify({ match: 'all', rules: [] }) },
        as(lead),
      ),
    ).toMatchObject({ totalCount: 2, totalCapped: false });
    await expect(names({ path: 'subject.statusId', op: 'exists' })).rejects.toMatchObject({
      code: 'INVALID_FILTER',
    });
  });

  it('refuses declining without the permission, and keeps other organisations out', async () => {
    const { lead, team } = await setup();
    const triage = await call(router.triages.create, { teamId: team.id, name: 'Spam' }, as(lead));
    const viewer = memberOf(lead.orgId, 'viewer', []);

    await expect(
      call(router.triages.decline, { id: triage.id, reason: 'No' }, as(viewer)),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(
      call(router.triages.decline, { id: triage.id, reason: 'No' }, as(memberOf(newOrg()))),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
