import { call } from '@orpc/server';
import { describe, expect, it } from 'vite-plus/test';
import { STATUS_TYPES } from '#/db/schema.ts';
import { router } from '#/router.ts';
import { as, memberOf, newOrg } from '#/test/helpers.ts';

type Rule = { path: string; op: string; value?: unknown };

type Group = { match: 'all' | 'any'; rules: (Rule | Group)[] };

const DAY = 86_400_000;

/** The UTC day `days` from now, as the bar sends a date. */
const day = (days: number) => new Date(Date.now() + days * DAY).toISOString().slice(0, 10);

/**
 * One team's tasks, each standing out on a field the bar offers: Outage (urgent, the lead's,
 * tagged bug and customer, 3 points, due tomorrow, for a customer), Docs (low, the dev's, tagged
 * docs, 8 points, due in 20 days, for a company, made by the dev), Idea (no priority, nobody's,
 * no tags, no estimate, no dates, in the backlog) and Shipped (done, in the project and its
 * milestone).
 */
const setup = async () => {
  const lead = memberOf(newOrg(), 'lead');
  const dev = memberOf(lead.orgId, 'dev');
  const team = await call(router.teams.create, { name: 'Core', memberIds: [dev.userId] }, as(lead));
  const statuses = await call(router.statuses.list, { teamId: team.id }, as(lead));
  const statusOf = (type: number) => statuses.find((status) => status.type === type)?.id;
  const tag = (name: string) => call(router.tags.create, { name }, as(lead));
  const [bug, docsTag, customer] = [await tag('bug'), await tag('docs'), await tag('customer')];

  const project = await call(
    router.projects.create,
    { name: 'Launch', teamIds: [team.id] },
    as(lead),
  );

  const milestone = await call(
    router.milestones.create,
    { projectId: project.id, name: 'Beta' },
    as(lead),
  );

  const add = (values: Record<string, unknown> & { name: string }, member = lead) =>
    call(router.tasks.create, { teamId: team.id, ...values }, as(member));

  const outage = await add({
    name: 'Outage',
    priority: 1,
    assigneeId: lead.userId,
    tagIds: [bug.id, customer.id],
    estimatePoint: 3,
    targetDate: new Date(Date.now() + DAY),
    customerId: 'cust-1',
  });

  const docs = await add(
    {
      name: 'Docs',
      priority: 4,
      assigneeId: dev.userId,
      tagIds: [docsTag.id],
      estimatePoint: 8,
      targetDate: new Date(Date.now() + 20 * DAY),
      companyId: 'comp-1',
    },
    dev,
  );

  const idea = await add({ name: 'Idea', statusId: statusOf(STATUS_TYPES.backlog) });

  const shipped = await add({
    name: 'Shipped',
    statusId: statusOf(STATUS_TYPES.completed),
    projectId: project.id,
    milestoneId: milestone.id,
  });

  const names = async (filter: Group, member = lead) =>
    (
      await call(
        router.tasks.list,
        { teamId: team.id, filter: JSON.stringify(filter), sort: 'created', limit: 100 },
        as(member),
      )
    ).items
      .map((task) => task.name)
      .toSorted();

  const all = (...rules: Rule[]) => names({ match: 'all', rules });

  return {
    lead,
    dev,
    team,
    bug,
    docsTag,
    customer,
    project,
    milestone,
    outage,
    docs,
    idea,
    shipped,
    names,
    all,
  };
};

describe('task list filter', () => {
  it('narrows by priority, status type and estimate', async () => {
    const { all } = await setup();

    expect(await all({ path: 'subject.priority', op: 'in', value: ['1', '4'] })).toEqual([
      'Docs',
      'Outage',
    ]);
    expect(await all({ path: 'subject.priority', op: 'eq', value: '0' })).toEqual([
      'Idea',
      'Shipped',
    ]);
    expect(
      await all({ path: 'subject.statusType', op: 'eq', value: String(STATUS_TYPES.backlog) }),
    ).toEqual(['Idea']);
    expect(
      await all({
        path: 'subject.statusType',
        op: 'not_in',
        value: [String(STATUS_TYPES.completed), String(STATUS_TYPES.backlog)],
      }),
    ).toEqual(['Docs', 'Outage']);
    expect(await all({ path: 'subject.estimatePoint', op: 'gt', value: 3 })).toEqual(['Docs']);
    expect(await all({ path: 'subject.estimatePoint', op: 'lte', value: '3' })).toEqual(['Outage']);
    // "Not 3" keeps the tasks with no estimate.
    expect(await all({ path: 'subject.estimatePoint', op: 'neq', value: 3 })).toEqual([
      'Docs',
      'Idea',
      'Shipped',
    ]);
    expect(await all({ path: 'subject.estimatePoint', op: 'not_exists' })).toEqual([
      'Idea',
      'Shipped',
    ]);
  });

  it('narrows by assignee, creator, customer and company, reading "me" as the asker', async () => {
    const { lead, dev, all, names } = await setup();

    expect(await all({ path: 'subject.assigneeId', op: 'eq', value: dev.userId })).toEqual([
      'Docs',
    ]);
    expect(await all({ path: 'subject.assigneeId', op: 'in', value: ['me'] })).toEqual(['Outage']);
    expect(
      await names(
        { match: 'all', rules: [{ path: 'subject.assigneeId', op: 'eq', value: 'me' }] },
        dev,
      ),
    ).toEqual(['Docs']);
    // "Not the lead's" keeps the unassigned.
    expect(await all({ path: 'subject.assigneeId', op: 'neq', value: lead.userId })).toEqual([
      'Docs',
      'Idea',
      'Shipped',
    ]);
    expect(await all({ path: 'subject.createdBy', op: 'eq', value: dev.userId })).toEqual(['Docs']);
    expect(await all({ path: 'subject.customerId', op: 'eq', value: 'cust-1' })).toEqual([
      'Outage',
    ]);
    expect(await all({ path: 'subject.companyId', op: 'exists' })).toEqual(['Docs']);
  });

  it('narrows by tags: has all, has any, has none, has some', async () => {
    const { bug, docsTag, customer, all } = await setup();

    expect(await all({ path: 'subject.tagIds', op: 'contains', value: bug.id })).toEqual([
      'Outage',
    ]);
    expect(await all({ path: 'subject.tagIds', op: 'in', value: [bug.id, docsTag.id] })).toEqual([
      'Docs',
      'Outage',
    ]);
    expect(await all({ path: 'subject.tagIds', op: 'not_in', value: [customer.id] })).toEqual([
      'Docs',
      'Idea',
      'Shipped',
    ]);
    expect(await all({ path: 'subject.tagIds', op: 'exists' })).toEqual(['Docs', 'Outage']);
    expect(await all({ path: 'subject.tagIds', op: 'not_exists' })).toEqual(['Idea', 'Shipped']);
  });

  it('narrows by project and milestone, with none for the tasks outside them', async () => {
    const { project, milestone, all } = await setup();

    expect(await all({ path: 'subject.projectId', op: 'eq', value: project.id })).toEqual([
      'Shipped',
    ]);
    expect(await all({ path: 'subject.milestoneId', op: 'in', value: [milestone.id] })).toEqual([
      'Shipped',
    ]);
    expect(await all({ path: 'subject.projectId', op: 'not_exists' })).toEqual([
      'Docs',
      'Idea',
      'Outage',
    ]);
    expect(await all({ path: 'subject.projectId', op: 'neq', value: project.id })).toEqual([
      'Docs',
      'Idea',
      'Outage',
    ]);
  });

  it('narrows by due date, by day and by window', async () => {
    const { all } = await setup();

    expect(
      await all({
        path: 'subject.targetDate',
        op: 'within_next',
        value: { amount: 7, unit: 'days' },
      }),
    ).toEqual(['Outage']);
    expect(
      await all({
        path: 'subject.targetDate',
        op: 'within_next',
        value: { amount: 1, unit: 'months' },
      }),
    ).toEqual(['Docs', 'Outage']);
    expect(await all({ path: 'subject.targetDate', op: 'gt', value: day(7) })).toEqual(['Docs']);
    expect(await all({ path: 'subject.targetDate', op: 'not_exists' })).toEqual([
      'Idea',
      'Shipped',
    ]);
    expect(await all({ path: 'subject.createdAt', op: 'eq', value: day(0) })).toHaveLength(4);
    expect(
      await all({
        path: 'subject.completedAt',
        op: 'within_last',
        value: { amount: 1, unit: 'days' },
      }),
    ).toEqual(['Shipped']);
  });

  it('reads "today" as the organisation’s day, on either side of the date line', async () => {
    // At any hour one of these is on another day than UTC: Kiritimati is UTC+14, Pago Pago UTC−11.
    for (const timezone of ['Pacific/Kiritimati', 'Pacific/Pago_Pago']) {
      const lead = memberOf(newOrg(), 'lead');
      const team = await call(router.teams.create, { name: 'Core' }, as(lead));

      await call(router.settings.update, { timezone }, as(lead));
      // Due now: today, wherever the organisation is.
      await call(
        router.tasks.create,
        { teamId: team.id, name: 'Due today', targetDate: new Date() },
        as(lead),
      );

      const today = await call(
        router.tasks.list,
        {
          teamId: team.id,
          filter: JSON.stringify({
            match: 'all',
            rules: [
              { path: 'subject.targetDate', op: 'within_next', value: { amount: 0, unit: 'days' } },
            ],
          }),
        },
        as(lead),
      );

      expect({ timezone, names: today.items.map((task) => task.name) }).toEqual({
        timezone,
        names: ['Due today'],
      });
    }
  });

  it('combines any and all, nested, and counts what the list lists', async () => {
    const { team, lead, bug, names } = await setup();

    // Urgent, or (tagged bug and estimated over 5): only the urgent one.
    const filter: Group = {
      match: 'any',
      rules: [
        { path: 'subject.priority', op: 'eq', value: '1' },
        {
          match: 'all',
          rules: [
            { path: 'subject.tagIds', op: 'contains', value: bug.id },
            { path: 'subject.estimatePoint', op: 'gt', value: 5 },
          ],
        },
      ],
    };

    expect(await names(filter)).toEqual(['Outage']);

    const notDone: Group = {
      match: 'all',
      rules: [{ path: 'subject.statusType', op: 'neq', value: String(STATUS_TYPES.completed) }],
    };

    const counts = await call(
      router.tasks.counts,
      { teamId: team.id, filter: JSON.stringify(notDone), groupBy: 'priority' },
      as(lead),
    );

    expect(counts.totalCount).toBe(3);
    expect(counts.groupCounts.reduce((sum, row) => sum + row.count, 0)).toBe(3);
    expect(await names(notDone)).toEqual(['Docs', 'Idea', 'Outage']);
  });

  it('refuses unknown fields, operators a field can’t take, and groups deeper than three', async () => {
    const { names, all } = await setup();

    await expect(all({ path: 'subject.nope', op: 'eq', value: 'x' })).rejects.toMatchObject({
      code: 'INVALID_FILTER',
    });
    await expect(all({ path: 'subject.tagIds', op: 'gt', value: 1 })).rejects.toMatchObject({
      code: 'INVALID_FILTER',
    });
    await expect(
      all({ path: 'subject.estimatePoint', op: 'gt', value: 'lots' }),
    ).rejects.toMatchObject({ code: 'INVALID_FILTER' });

    const deep: Group = {
      match: 'all',
      rules: [{ match: 'all', rules: [{ match: 'all', rules: [{ match: 'all', rules: [] }] }] }],
    };

    await expect(names(deep)).rejects.toMatchObject({ code: 'INVALID_FILTER' });
  });
});
