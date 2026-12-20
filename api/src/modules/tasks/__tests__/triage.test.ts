import { call } from '@orpc/server';
import { describe, expect, it } from 'vite-plus/test';
import { AUDIT, TIMELINES } from '#/core.ts';
import { EVENTS } from '#/events.ts';
import { STATUS_TYPES } from '#/db/schema.ts';
import { router } from '#/router.ts';
import { as, auditOf, eventsOf, memberOf, newOrg } from '#/test/helpers.ts';

const setup = async () => {
  const orgId = newOrg();
  const lead = memberOf(orgId, 'lead');

  const team = await call(
    router.teams.create,
    { name: 'Support', memberIds: ['agent'], triageEnabled: true },
    as(lead),
  );

  const statusOf = async (type: number) =>
    (await call(router.statuses.list, { teamId: team.id, type }, as(lead)))[0];

  const names = async (input: { teamId?: string } = { teamId: team.id }) =>
    (await call(router.tasks.list, { ...input }, as(lead))).items.map((task) => task.name);

  const inbox = async () =>
    (await call(router.tasks.triage, { teamId: team.id }, as(lead))).items.map((task) => task.name);

  return { orgId, lead, team, statusOf, names, inbox };
};

describe('triage: requests are tasks waiting in the Triage status', () => {
  it('numbers a request with the team’s tasks, keeps it out of lists, and notifies the team', async () => {
    const { orgId, lead, team, statusOf, names, inbox } = await setup();
    const closed = await call(router.teams.create, { name: 'Closed' }, as(lead));

    await expect(
      call(router.tasks.request, { teamId: closed.id, name: 'x' }, as(lead)),
    ).rejects.toThrow("The team doesn't take triage requests");

    await call(router.tasks.create, { teamId: team.id, name: 'Known bug' }, as(lead));

    const request = await call(
      router.tasks.request,
      { teamId: team.id, name: 'Printer jam', customerId: 'c1' },
      as(lead),
    );

    expect(request).toMatchObject({
      number: 2,
      statusId: (await statusOf(STATUS_TYPES.triage))?.id,
      statusType: STATUS_TYPES.triage,
      createdBy: 'lead',
    });
    expect(await names()).toEqual(['Known bug']);
    expect(await inbox()).toEqual(['Printer jam']);

    const [event] = await eventsOf(orgId, EVENTS.triageCreated);

    expect(event).toMatchObject({
      entity_type: TIMELINES.task,
      entity_id: request.id,
      subject_type: 'customer',
      subject_id: 'c1',
    });
    expect(event?.notify?.userIds).toEqual(['agent']);
  });

  it('accepts a request: same id and number, its asker, in the backlog, with the reason', async () => {
    const { orgId, lead, team, statusOf, names, inbox } = await setup();
    const asker = memberOf(lead.orgId, 'asker');
    const tag = await call(router.tags.create, { name: 'Links' }, as(lead));

    const request = await call(
      router.tasks.request,
      { teamId: team.id, name: 'Broken link', tagIds: [tag.id] },
      as(asker),
    );

    const task = await call(
      router.tasks.accept,
      { id: request.id, reason: 'Reproduced it' },
      as(lead),
    );

    expect(task).toMatchObject({
      id: request.id,
      number: request.number,
      createdBy: 'asker',
      statusId: (await statusOf(STATUS_TYPES.backlog))?.id,
      tagIds: [tag.id],
    });
    expect((await eventsOf(orgId, EVENTS.triageAccepted))[0]).toMatchObject({
      entity_type: TIMELINES.task,
      entity_id: task.id,
      summary: 'Accepted the request: Reproduced it',
    });
    expect(await inbox()).toEqual([]);
    expect(await names()).toEqual(['Broken link']);
    await expect(call(router.tasks.accept, { id: task.id }, as(lead))).rejects.toThrow(
      "The task isn't waiting in triage",
    );
  });

  it('accepts into a status the team picked, only the team’s own and past triage', async () => {
    const { lead, team, statusOf } = await setup();
    const other = await call(router.teams.create, { name: 'Other' }, as(lead));
    const request = await call(router.tasks.request, { teamId: team.id, name: 'Crash' }, as(lead));
    const started = await statusOf(STATUS_TYPES.started);
    const [foreign] = await call(router.statuses.list, { teamId: other.id }, as(lead));

    await expect(
      call(router.tasks.accept, { id: request.id, statusId: foreign?.id }, as(lead)),
    ).rejects.toThrow("The status isn't one of the team's");
    await expect(
      call(
        router.tasks.accept,
        { id: request.id, statusId: (await statusOf(STATUS_TYPES.triage))?.id },
        as(lead),
      ),
    ).rejects.toThrow('Accept it into a status past triage');

    expect(
      await call(router.tasks.accept, { id: request.id, statusId: started?.id }, as(lead)),
    ).toMatchObject({ statusId: started?.id, statusType: STATUS_TYPES.started });
  });

  it('declines with a reason: a cancelled task, audited, declined only once', async () => {
    const { orgId, lead, team, statusOf, names, inbox } = await setup();
    const request = await call(router.tasks.request, { teamId: team.id, name: 'Spam' }, as(lead));

    await expect(
      call(router.tasks.decline, { id: request.id, reason: ' ' }, as(lead)),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });

    expect(
      await call(router.tasks.decline, { id: request.id, reason: 'Not ours' }, as(lead)),
    ).toMatchObject({
      number: request.number,
      statusId: (await statusOf(STATUS_TYPES.cancelled))?.id,
      statusType: STATUS_TYPES.cancelled,
      declineReason: 'Not ours',
    });
    await expect(
      call(router.tasks.decline, { id: request.id, reason: 'Again' }, as(lead)),
    ).rejects.toThrow("The task isn't waiting in triage");
    expect(await inbox()).toEqual([]);
    expect(await names()).toEqual(['Spam']);
    expect(await auditOf(orgId)).toMatchObject([
      { action: AUDIT.triageDeclined, target_type: 'task', target_id: request.id },
    ]);
  });

  it("narrows the inbox by the filter bar's rules, and refuses a field it hasn't", async () => {
    const { lead, team } = await setup();
    const asker = memberOf(lead.orgId, 'asker');
    const web = await call(router.tags.create, { name: 'web' }, as(lead));

    const urgent = await call(
      router.tasks.request,
      { teamId: team.id, name: 'Site down', priority: 1, tagIds: [web.id], customerId: 'cust-1' },
      as(asker),
    );

    await call(router.tasks.request, { teamId: team.id, name: 'Typo', priority: 4 }, as(lead));

    const ids = async (rule: { path: string; op: string; value?: unknown }, member = lead) =>
      (
        await call(
          router.tasks.triage,
          { teamId: team.id, filter: JSON.stringify({ match: 'all', rules: [rule] }) },
          as(member),
        )
      ).items.map((task) => task.id);

    expect(await ids({ path: 'subject.priority', op: 'in', value: ['1'] })).toEqual([urgent.id]);
    expect(await ids({ path: 'subject.tagIds', op: 'in', value: [web.id] })).toEqual([urgent.id]);
    expect(await ids({ path: 'subject.customerId', op: 'in', value: ['cust-1'] })).toEqual([
      urgent.id,
    ]);
    // "me" is the member asking.
    expect(await ids({ path: 'subject.createdBy', op: 'in', value: ['me'] }, asker)).toEqual([
      urgent.id,
    ]);
    // The count is of every match, not of the page.
    expect(await call(router.tasks.triage, { teamId: team.id, limit: 1 }, as(lead))).toMatchObject({
      totalCount: 2,
      totalCapped: false,
    });
    await expect(ids({ path: 'subject.statusId', op: 'exists' })).rejects.toMatchObject({
      code: 'INVALID_FILTER',
    });
  });

  it('refuses declining without the permission, and keeps other organisations out', async () => {
    const { lead, team } = await setup();
    const request = await call(router.tasks.request, { teamId: team.id, name: 'Spam' }, as(lead));
    const viewer = memberOf(lead.orgId, 'viewer', []);

    await expect(
      call(router.tasks.decline, { id: request.id, reason: 'No' }, as(viewer)),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(
      call(router.tasks.decline, { id: request.id, reason: 'No' }, as(memberOf(newOrg()))),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('the Triage status comes and goes with triage', () => {
  it('adds it when triage is turned on, and keeps it as triage’s own', async () => {
    const { lead } = await setup();
    const team = await call(router.teams.create, { name: 'Desk' }, as(lead));

    const triageOf = async () =>
      call(router.statuses.list, { teamId: team.id, type: STATUS_TYPES.triage }, as(lead));

    expect(await triageOf()).toEqual([]);

    await call(router.teams.update, { id: team.id, triageEnabled: true }, as(lead));
    await call(router.teams.update, { id: team.id, triageEnabled: true }, as(lead));

    const [triage, ...more] = await triageOf();

    expect(triage).toMatchObject({ name: 'Triage', type: STATUS_TYPES.triage });
    expect(more).toEqual([]);
    await expect(call(router.statuses.remove, { id: triage?.id ?? '' }, as(lead))).rejects.toThrow(
      "The Triage status can't be deleted",
    );
    await expect(
      call(router.statuses.update, { id: triage?.id ?? '', type: STATUS_TYPES.backlog }, as(lead)),
    ).rejects.toThrow('The Triage status keeps its type');
  });

  it('moves the requests waiting to the backlog when triage is turned off', async () => {
    const { lead, team, statusOf, names } = await setup();
    const request = await call(router.tasks.request, { teamId: team.id, name: 'Crash' }, as(lead));

    await call(
      router.tasks.snooze,
      { id: request.id, until: new Date(Date.now() + 86_400_000) },
      as(lead),
    );
    await call(router.teams.update, { id: team.id, triageEnabled: false }, as(lead));

    expect(await statusOf(STATUS_TYPES.triage)).toBeUndefined();
    expect(await call(router.tasks.get, { id: request.id }, as(lead))).toMatchObject({
      number: request.number,
      statusType: STATUS_TYPES.backlog,
      snoozedUntil: null,
    });
    expect(await names()).toEqual(['Crash']);
  });

  it('moves a request to another team’s triage, or its backlog when it takes none', async () => {
    const { lead, team } = await setup();
    const desk = await call(router.teams.create, { name: 'Desk', triageEnabled: true }, as(lead));
    const plain = await call(router.teams.create, { name: 'Plain' }, as(lead));
    const request = await call(router.tasks.request, { teamId: team.id, name: 'Move' }, as(lead));

    expect(
      await call(router.tasks.update, { id: request.id, teamId: desk.id }, as(lead)),
    ).toMatchObject({ teamId: desk.id, statusType: STATUS_TYPES.triage });
    expect(
      await call(router.tasks.update, { id: request.id, teamId: plain.id }, as(lead)),
    ).toMatchObject({ teamId: plain.id, statusType: STATUS_TYPES.backlog });
  });
});
