import { call } from '@orpc/server';
import { describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/core.ts';
import { EVENTS } from '#/events.ts';
import { STATUS_TYPES } from '#/db/schema.ts';
import { router } from '#/router.ts';
import { as, eventsOf, memberOf, newOrg, signalsOf } from '#/test/helpers.ts';

const setup = async () => {
  const orgId = newOrg();
  const lead = memberOf(orgId, 'lead');
  const team = await call(router.teams.create, { name: 'Platform', memberIds: ['dev'] }, as(lead));
  const statuses = await call(router.statuses.list, { teamId: team.id }, as(lead));

  const statusOf = (type: number) => {
    const status = statuses.find((candidate) => candidate.type === type);

    if (!status) throw new Error(`no status of type ${type}`);

    return status;
  };

  return { orgId, lead, team, statusOf };
};

/** The list bar's filter with one rule, as erxes-ui's `useListFilterParams()` sends it. */
const rules = (rule: { path: string; op: string; value?: unknown }) =>
  JSON.stringify({ match: 'all', rules: [rule] });

describe('tasks', () => {
  it('numbers tasks per team and starts them in the first to-do status', async () => {
    const { lead, team, statusOf } = await setup();

    const first = await call(
      router.tasks.create,
      { teamId: team.id, name: 'Login page' },
      as(lead),
    );

    const second = await call(router.tasks.create, { teamId: team.id, name: 'Sign-up' }, as(lead));

    expect(first).toMatchObject({
      number: 1,
      statusId: statusOf(STATUS_TYPES.unstarted).id,
      statusType: 2,
      createdBy: 'lead',
    });
    expect(second.number).toBe(2);
  });

  it('notifies the assignee, but not someone assigning themselves', async () => {
    const { orgId, lead, team } = await setup();

    await call(
      router.tasks.create,
      { teamId: team.id, name: 'Mine', assigneeId: 'lead' },
      as(lead),
    );
    await call(
      router.tasks.create,
      { teamId: team.id, name: 'Yours', assigneeId: 'dev' },
      as(lead),
    );

    const assigned = await eventsOf(orgId, EVENTS.taskAssigned);

    expect(assigned.map((event) => event.notify?.userIds ?? null)).toEqual([null, ['dev']]);
    expect(await signalsOf(orgId)).toContain('tasks');
  });

  it('refuses a status of another team and a project the team is not in', async () => {
    const { lead, team } = await setup();
    const other = await call(router.teams.create, { name: 'Design' }, as(lead));
    const [foreign] = await call(router.statuses.list, { teamId: other.id }, as(lead));

    const project = await call(
      router.projects.create,
      { name: 'Brand', teamIds: [other.id] },
      as(lead),
    );

    await expect(
      call(router.tasks.create, { teamId: team.id, name: 'x', statusId: foreign?.id }, as(lead)),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(
      call(router.tasks.create, { teamId: team.id, name: 'x', projectId: project.id }, as(lead)),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });

  it('moves a task to another team with its number, a status of the same type and no cycle', async () => {
    const { lead, team, statusOf } = await setup();
    const other = await call(router.teams.create, { name: 'Design' }, as(lead));

    await call(router.tasks.create, { teamId: other.id, name: 'Existing' }, as(lead));

    const task = await call(
      router.tasks.create,
      { teamId: team.id, name: 'Logo', statusId: statusOf(STATUS_TYPES.started).id },
      as(lead),
    );

    const moved = await call(router.tasks.update, { id: task.id, teamId: other.id }, as(lead));

    const otherStarted = (
      await call(router.statuses.list, { teamId: other.id, type: STATUS_TYPES.started }, as(lead))
    )[0];

    expect(moved).toMatchObject({
      teamId: other.id,
      number: 2,
      statusId: otherStarted?.id,
      cycleId: null,
    });
  });

  it('filters by cycle: in one, in none, and not in the next one', async () => {
    const { lead, team } = await setup();

    await call(router.teams.update, { id: team.id, cycleEnabled: true }, as(lead));
    const start = new Date(Date.now() + 86_400_000);

    const cycle = await call(
      router.cycles.create,
      { teamId: team.id, startDate: start, endDate: new Date(start.getTime() + 7 * 86_400_000) },
      as(lead),
    );

    const planned = await call(
      router.tasks.create,
      { teamId: team.id, name: 'Planned', cycleId: cycle.id },
      as(lead),
    );

    const loose = await call(router.tasks.create, { teamId: team.id, name: 'Loose' }, as(lead));

    const ids = async (rule: { path: string; op: string; value?: unknown }) =>
      (await call(router.tasks.list, { teamId: team.id, filter: rules(rule) }, as(lead))).items
        .map((task) => task.id)
        .toSorted();

    expect(await ids({ path: 'subject.cycle', op: 'exists' })).toEqual([planned.id]);
    expect(await ids({ path: 'subject.cycle', op: 'not_exists' })).toEqual([loose.id]);
    expect(await ids({ path: 'subject.cycle', op: 'not_in', value: ['upcoming'] })).toEqual([
      loose.id,
    ]);
  });

  it('puts a task in the open cycle its due date falls in', async () => {
    const { lead, team } = await setup();

    await call(router.teams.update, { id: team.id, cycleEnabled: true }, as(lead));
    const start = new Date(Date.now() + 86_400_000);

    const cycle = await call(
      router.cycles.create,
      { teamId: team.id, startDate: start, endDate: new Date(start.getTime() + 7 * 86_400_000) },
      as(lead),
    );

    const task = await call(router.tasks.create, { teamId: team.id, name: 'Due soon' }, as(lead));

    const updated = await call(
      router.tasks.update,
      { id: task.id, targetDate: new Date(start.getTime() + 2 * 86_400_000) },
      as(lead),
    );

    expect(updated.cycleId).toBe(cycle.id);
  });

  it('lists by status type, then status order, in pages, with filters', async () => {
    const { lead, team, statusOf } = await setup();

    const backlog = await call(
      router.tasks.create,
      { teamId: team.id, name: 'Later', statusId: statusOf(STATUS_TYPES.backlog).id },
      as(lead),
    );

    const doing = await call(
      router.tasks.create,
      {
        teamId: team.id,
        name: 'Now',
        statusId: statusOf(STATUS_TYPES.started).id,
        assigneeId: 'dev',
      },
      as(lead),
    );

    const todo = await call(
      router.tasks.create,
      { teamId: team.id, name: 'Next', priority: 1 },
      as(lead),
    );

    const first = await call(router.tasks.list, { teamId: team.id, limit: 2 }, as(lead));

    expect(first.items.map((task) => task.id)).toEqual([doing.id, todo.id]);
    expect(first).toMatchObject({ totalCount: 3, totalCapped: false });

    const rest = await call(
      router.tasks.list,
      { teamId: team.id, limit: 2, cursor: first.nextCursor ?? '' },
      as(lead),
    );

    expect(rest.items.map((task) => task.id)).toEqual([backlog.id]);
    expect(rest.nextCursor).toBeNull();

    const unassigned = await call(
      router.tasks.list,
      { teamId: team.id, filter: rules({ path: 'subject.assigneeId', op: 'not_exists' }) },
      as(lead),
    );

    expect(unassigned.items.map((task) => task.id).toSorted()).toEqual(
      [backlog.id, todo.id].toSorted(),
    );
    expect(
      (
        await call(
          router.tasks.list,
          { teamId: team.id, filter: rules({ path: 'subject.priority', op: 'in', value: ['1'] }) },
          as(lead),
        )
      ).items,
    ).toHaveLength(1);
    expect(
      (await call(router.tasks.list, { search: 'nex' }, as(lead))).items.map((task) => task.id),
    ).toEqual([todo.id]);
    expect(
      (
        await call(router.tasks.list, { mine: 'assigned' }, as(memberOf(lead.orgId, 'dev')))
      ).items.map((task) => task.id),
    ).toEqual([doing.id]);
  });

  it("applies the filter bar's rules, any or all, and refuses a field it hasn't", async () => {
    const { lead, team } = await setup();

    const urgent = await call(
      router.tasks.create,
      { teamId: team.id, name: 'Urgent', priority: 1, assigneeId: 'dev', customerId: 'cust-1' },
      as(lead),
    );

    const low = await call(
      router.tasks.create,
      { teamId: team.id, name: 'Low', priority: 4, targetDate: new Date(), companyId: 'acme' },
      as(lead),
    );

    const ids = async (filter: string) =>
      (await call(router.tasks.list, { teamId: team.id, filter }, as(lead))).items
        .map((task) => task.id)
        .toSorted();

    // "me" is the member asking.
    expect(
      await call(
        router.tasks.list,
        { teamId: team.id, filter: rules({ path: 'subject.assigneeId', op: 'in', value: ['me'] }) },
        as(memberOf(lead.orgId, 'dev')),
      ).then((page) => page.items.map((task) => task.id)),
    ).toEqual([urgent.id]);
    expect(
      await ids(
        rules({
          path: 'subject.targetDate',
          op: 'within_next',
          value: { amount: 7, unit: 'days' },
        }),
      ),
    ).toEqual([low.id]);
    expect(
      await ids(
        JSON.stringify({
          match: 'any',
          rules: [
            { path: 'subject.priority', op: 'eq', value: 1 },
            { path: 'subject.priority', op: 'eq', value: 4 },
          ],
        }),
      ),
    ).toEqual([urgent.id, low.id].toSorted());
    expect(await ids(rules({ path: 'subject.priority', op: 'not_in', value: ['1'] }))).toEqual([
      low.id,
    ]);
    // A customer or company rule picks contacts by id.
    expect(await ids(rules({ path: 'subject.customerId', op: 'in', value: ['cust-1'] }))).toEqual([
      urgent.id,
    ]);
    expect(await ids(rules({ path: 'subject.companyId', op: 'not_in', value: ['acme'] }))).toEqual([
      urgent.id,
    ]);
    expect(await ids(rules({ path: 'subject.customerId', op: 'not_exists' }))).toEqual([low.id]);
    await expect(ids(rules({ path: 'subject.orgId', op: 'eq', value: 'x' }))).rejects.toMatchObject(
      { code: 'INVALID_FILTER' },
    );
  });

  it('shows each organisation only its own tasks', async () => {
    const { lead, team } = await setup();
    const task = await call(router.tasks.create, { teamId: team.id, name: 'Secret' }, as(lead));
    const stranger = memberOf(newOrg());

    expect((await call(router.tasks.list, {}, as(stranger))).items).toEqual([]);
    await expect(call(router.tasks.get, { id: task.id }, as(stranger))).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await expect(
      call(router.tasks.update, { id: task.id, name: 'Mine' }, as(stranger)),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('lets only those granted read, and only those granted change', async () => {
    const { orgId, lead, team } = await setup();
    const reader = memberOf(orgId, 'reader', [PERMISSIONS.taskView]);

    await call(router.tasks.create, { teamId: team.id, name: 'Visible' }, as(lead));

    expect((await call(router.tasks.list, { teamId: team.id }, as(reader))).items).toHaveLength(1);
    await expect(
      call(router.tasks.list, { teamId: team.id }, as(memberOf(orgId, 'none', []))),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(
      call(router.tasks.create, { teamId: team.id, name: 'Nope' }, as(reader)),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(
      call(
        router.tasks.create,
        { teamId: team.id, name: 'Nope' },
        as(memberOf(orgId, 'creator', [PERMISSIONS.taskUpdate])),
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('deletes a task', async () => {
    const { lead, team } = await setup();
    const task = await call(router.tasks.create, { teamId: team.id, name: 'Gone' }, as(lead));

    await call(router.tasks.remove, { id: task.id }, as(lead));

    await expect(call(router.tasks.get, { id: task.id }, as(lead))).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});
