import { call } from '@orpc/server';
import { describe, expect, it } from 'vite-plus/test';
import { STATUS_TYPES } from '#/db/schema.ts';
import { router } from '#/router.ts';
import { as, memberOf, newOrg } from '#/test/helpers.ts';

const DAY = 86_400_000;

/** A 500-character name, Cyrillic but its last letter: about 1,000 bytes of UTF-8. */
const long = (last: string) => `${'Ө'.repeat(499)}${last}`;

/** Three projects: Beta started and half done, Alpha in backlog, Gamma done. */
const setup = async () => {
  const lead = memberOf(newOrg(), 'lead');
  const team = await call(router.teams.create, { name: 'Web' }, as(lead));
  const statuses = await call(router.statuses.list, { teamId: team.id }, as(lead));
  const done = statuses.find((status) => status.type === STATUS_TYPES.completed)?.id;

  const create = (name: string, fields: Record<string, number | Date>) =>
    call(router.projects.create, { name, teamIds: [team.id], ...fields }, as(lead));

  const beta = await create('Beta', {
    status: STATUS_TYPES.started,
    priority: 3,
    targetDate: new Date(Date.now() + 10 * DAY),
  });

  const alpha = await create('alpha', { status: STATUS_TYPES.backlog, priority: 0 });

  const gamma = await create('Gamma', {
    status: STATUS_TYPES.completed,
    priority: 1,
    targetDate: new Date(Date.now() + 2 * DAY),
  });

  await call(
    router.tasks.create,
    { teamId: team.id, name: 'Done', projectId: beta.id, statusId: done },
    as(lead),
  );
  await call(router.tasks.create, { teamId: team.id, name: 'Open', projectId: beta.id }, as(lead));
  await call(
    router.tasks.create,
    { teamId: team.id, name: 'Shipped', projectId: gamma.id, statusId: done },
    as(lead),
  );

  return { lead, alpha, beta, gamma };
};

/** Every page of a sort, two rows at a time, so the cursor is used. */
const names = async (
  lead: ReturnType<typeof memberOf>,
  input: {
    sort: 'status' | 'name' | 'priority' | 'targetDate' | 'progress';
    descending?: boolean;
    groupByStatus?: boolean;
  },
) => {
  const seen: string[] = [];
  let cursor: string | undefined;

  do {
    const page = await call(router.projects.list, { ...input, cursor, limit: 2 }, as(lead));

    seen.push(...page.items.map((project) => project.name));
    cursor = page.nextCursor ?? undefined;
  } while (cursor);

  return seen;
};

describe('project list', () => {
  it('sorts by each column across pages, both ways', async () => {
    const { lead } = await setup();

    expect(await names(lead, { sort: 'name' })).toEqual(['alpha', 'Beta', 'Gamma']);
    expect(await names(lead, { sort: 'name', descending: true })).toEqual([
      'Gamma',
      'Beta',
      'alpha',
    ]);
    // Urgent first, no priority last.
    expect(await names(lead, { sort: 'priority' })).toEqual(['Gamma', 'Beta', 'alpha']);
    // Soonest first, undated last.
    expect(await names(lead, { sort: 'targetDate' })).toEqual(['Gamma', 'Beta', 'alpha']);
    expect(await names(lead, { sort: 'progress' })).toEqual(['alpha', 'Beta', 'Gamma']);
    expect(await names(lead, { sort: 'status' })).toEqual(['Beta', 'alpha', 'Gamma']);
  });

  it('pages through the longest names, multibyte ones included', async () => {
    const lead = memberOf(newOrg(), 'lead');
    const team = await call(router.teams.create, { name: 'Web' }, as(lead));

    for (const name of [long('c'), long('a'), long('b')]) {
      await call(router.projects.create, { name, teamIds: [team.id] }, as(lead));
    }

    expect(await names(lead, { sort: 'name' })).toEqual([long('a'), long('b'), long('c')]);
  });

  it('keeps each status together when grouping', async () => {
    const { lead } = await setup();

    expect(await names(lead, { sort: 'name', descending: true, groupByStatus: true })).toEqual([
      'Beta',
      'alpha',
      'Gamma',
    ]);
  });

  it('lists one status, and counts each status the filter takes', async () => {
    const { lead } = await setup();

    const started = await call(router.projects.list, { status: STATUS_TYPES.started }, as(lead));

    expect(started.items.map((project) => project.name)).toEqual(['Beta']);
    expect(started.totalCount).toBe(1);

    const counts = await call(router.projects.counts, { search: 'a' }, as(lead));

    expect(counts.totalCount).toBe(3);
    expect(counts.statusCounts.toSorted((a, b) => a.status - b.status)).toEqual([
      { status: STATUS_TYPES.started, count: 1 },
      { status: STATUS_TYPES.backlog, count: 1 },
      { status: STATUS_TYPES.completed, count: 1 },
    ]);
    expect((await call(router.projects.counts, { search: 'gam' }, as(lead))).statusCounts).toEqual([
      { status: STATUS_TYPES.completed, count: 1 },
    ]);
  });

  it('sums each project’s scope, and shows another organisation nothing', async () => {
    const { lead, alpha, beta } = await setup();

    const rows = await call(router.projects.summaries, { ids: [alpha.id, beta.id] }, as(lead));

    expect(rows.toSorted((a, b) => a.id.localeCompare(b.id))).toEqual(
      [
        { id: alpha.id, totalScope: 0, totalStartedScope: 0, totalCompletedScope: 0 },
        { id: beta.id, totalScope: 2, totalStartedScope: 0, totalCompletedScope: 1 },
      ].toSorted((a, b) => a.id.localeCompare(b.id)),
    );
    expect(
      await call(router.projects.summaries, { ids: [beta.id] }, as(memberOf(newOrg()))),
    ).toEqual([]);
    expect((await call(router.projects.list, {}, as(memberOf(newOrg())))).items).toEqual([]);
  });
});
