import { call } from '@orpc/server';
import { describe, expect, it } from 'vite-plus/test';
import { STATUS_TYPES } from '#/db/schema.ts';
import { router } from '#/router.ts';
import { as, memberOf, newOrg } from '#/test/helpers.ts';

type Rule = { path: string; op: string; value?: unknown };

/** The day `days` from now, as the bar sends a date. */
const inDays = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

/** Two teams' projects: Launch (Web, led by the lead, tagged), Docs (Ops, the dev in it). */
const setup = async () => {
  const lead = memberOf(newOrg(), 'lead');
  const dev = memberOf(lead.orgId, 'dev');
  const web = await call(router.teams.create, { name: 'Web' }, as(lead));
  const ops = await call(router.teams.create, { name: 'Ops' }, as(lead));
  const release = await call(router.tags.create, { name: 'release' }, as(lead));

  const launch = await call(
    router.projects.create,
    {
      name: 'Launch site',
      teamIds: [web.id],
      status: STATUS_TYPES.started,
      priority: 1,
      leadId: lead.userId,
      tagIds: [release.id],
      customerId: 'cust-1',
      startDate: new Date(Date.now() - 2 * 86_400_000),
      targetDate: new Date(Date.now() + 30 * 86_400_000),
    },
    as(lead),
  );

  const docs = await call(
    router.projects.create,
    { name: 'Write docs', teamIds: [ops.id], memberIds: [dev.userId], priority: 4 },
    as(lead),
  );

  const ids = async (rules: Rule[], member = lead, match: 'all' | 'any' = 'all') => {
    const page = await call(
      router.projects.list,
      { filter: JSON.stringify({ match, rules }) },
      as(member),
    );

    return page.items.map((project) => project.id).toSorted();
  };

  return { lead, dev, web, ops, release, launch, docs, ids };
};

describe('project list filter', () => {
  it('narrows by each field the bar offers', async () => {
    const { lead, web, ops, release, launch, docs, ids } = await setup();

    expect(await ids([{ path: 'subject.name', op: 'contains', value: 'docs' }])).toEqual([docs.id]);
    expect(
      await ids([{ path: 'subject.status', op: 'in', value: [String(STATUS_TYPES.started)] }]),
    ).toEqual([launch.id]);
    expect(await ids([{ path: 'subject.priority', op: 'in', value: ['4'] }])).toEqual([docs.id]);
    expect(await ids([{ path: 'subject.leadId', op: 'in', value: [lead.userId] }])).toEqual([
      launch.id,
    ]);
    expect(await ids([{ path: 'subject.leadId', op: 'not_exists' }])).toEqual([docs.id]);
    expect(await ids([{ path: 'subject.teamIds', op: 'in', value: [ops.id] }])).toEqual([docs.id]);
    expect(await ids([{ path: 'subject.teamIds', op: 'not_in', value: [ops.id] }])).toEqual([
      launch.id,
    ]);
    expect(await ids([{ path: 'subject.tagIds', op: 'in', value: [release.id] }])).toEqual([
      launch.id,
    ]);
    expect(await ids([{ path: 'subject.tagIds', op: 'not_exists' }])).toEqual([docs.id]);
    expect(await ids([{ path: 'subject.customerId', op: 'in', value: ['cust-1'] }])).toEqual([
      launch.id,
    ]);
    expect(await ids([{ path: 'subject.companyId', op: 'exists' }])).toEqual([]);
    expect(
      await ids([{ path: 'subject.startDate', op: 'within_last', value: { amount: 7 } }]),
    ).toEqual([launch.id]);
    expect(await ids([{ path: 'subject.targetDate', op: 'lt', value: inDays(60) }])).toEqual([
      launch.id,
    ]);
    expect(
      await ids([{ path: 'subject.createdAt', op: 'within_last', value: { amount: 1 } }]),
    ).toEqual([launch.id, docs.id].toSorted());
    expect(
      await ids([{ path: 'subject.updatedAt', op: 'more_than_ago', value: { amount: 1 } }]),
    ).toEqual([]);
    // Any of two rules; the team's own id narrows too.
    expect(
      await ids(
        [
          { path: 'subject.teamIds', op: 'in', value: [web.id] },
          { path: 'subject.priority', op: 'in', value: ['4'] },
        ],
        lead,
        'any',
      ),
    ).toEqual([launch.id, docs.id].toSorted());
  });

  it("filters dates by the day they fall on in the organisation's time zone", async () => {
    const { lead, web, ids } = await setup();

    await call(router.settings.update, { timezone: 'Asia/Ulaanbaatar' }, as(lead));

    // 21 November picked in Ulaanbaatar is saved as its midnight there: 16:00 UTC the day before.
    const due = await call(
      router.projects.create,
      { name: 'Due 21 Nov', teamIds: [web.id], targetDate: new Date('2026-11-20T16:00:00Z') },
      as(lead),
    );

    expect(await ids([{ path: 'subject.targetDate', op: 'eq', value: '2026-11-21' }])).toEqual([
      due.id,
    ]);
    expect(await ids([{ path: 'subject.targetDate', op: 'eq', value: '2026-11-20' }])).toEqual([]);
  });

  it('reads "me" as the member asking', async () => {
    const { lead, dev, launch, docs, ids } = await setup();

    expect(await ids([{ path: 'subject.memberIds', op: 'in', value: ['me'] }], dev)).toEqual([
      docs.id,
    ]);
    expect(await ids([{ path: 'subject.leadId', op: 'in', value: ['me'] }], lead)).toEqual([
      launch.id,
    ]);
  });

  it('counts what matches, beside the page', async () => {
    const { lead } = await setup();

    const page = await call(
      router.projects.list,
      {
        limit: 1,
        filter: JSON.stringify({
          match: 'all',
          rules: [{ path: 'subject.createdAt', op: 'within_last', value: { amount: 1 } }],
        }),
      },
      as(lead),
    );

    expect(page.items).toHaveLength(1);
    expect(page).toMatchObject({ totalCount: 2, totalCapped: false });
  });

  it("refuses a field the bar hasn't and an operator a field can't apply", async () => {
    const { ids } = await setup();

    await expect(ids([{ path: 'subject.statusId', op: 'exists' }])).rejects.toMatchObject({
      code: 'INVALID_FILTER',
    });
    await expect(ids([{ path: 'subject.name', op: 'gt', value: 'a' }])).rejects.toMatchObject({
      code: 'INVALID_FILTER',
    });
  });
});
