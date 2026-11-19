import { ObjectId } from 'mongodb';
import { describe, expect, it } from 'vite-plus/test';
import { STATUS_TYPES } from '../api/src/db/schema.ts';
import { contactsOf, convertTag } from './card-steps.ts';
import {
  archivedStatusId,
  cardNumber,
  convertCard,
  doneStatusId,
  ORPHAN_TEAM_ID,
  placeCard,
  stageTypes,
} from './cards.ts';
import { type Context, convertCycle, convertTask, convertTriage } from './convert.ts';
import { OldCard, OldCycle, OldTask, OldTriage } from './documents.ts';
import { Target } from './target.ts';

// The transforms on synthetic old documents, read through the same zod readers the import uses.

const contextOf = (target = new Target()): Context => ({
  orgId: 'org-1',
  target,
  idOf: (kind, id) => (kind === 'user' && id === 'merged-user' ? 'kept-user' : id),
  tagOf: (id) => (target.tags.has(id) ? id : null),
});

const card = (fields: Record<string, unknown>) =>
  OldCard.parse({ _id: 'card-1', name: 'Fix the invoice form', stageId: 'stage-todo', ...fields });

const opTask = (fields: Record<string, unknown>) =>
  OldTask.parse({
    _id: new ObjectId('68c7b3d971837212b43c6941'),
    name: 'Merge settings',
    teamId: new ObjectId('68c7b3da71837212b43c6a72'),
    status: new ObjectId('68c7b3da71837212b43c6af7'),
    number: 1,
    tagIds: [],
    labelIds: [],
    segmentIds: [],
    ...fields,
  });

describe('readers', () => {
  it('reads ObjectIds as hex ids and old string dates as dates', () => {
    const read = card({ createdAt: '2024-06-10T09:05:47.527Z', modifiedAt: 'not a date' });

    expect(read.id).toBe('card-1');
    expect(read.createdAt?.toISOString()).toBe('2024-06-10T09:05:47.527Z');
    expect(read.modifiedAt).toBeNull();
    expect(opTask({}).teamId).toBe('68c7b3da71837212b43c6a72');
  });
});

describe('stages', () => {
  it('reads done and lost from the win probability, backlog by name, then to do and in progress', () => {
    const types = stageTypes([
      { id: 's4', name: 'Done', probability: 'Won', order: 3 },
      { id: 's2', name: 'Doing', probability: '50%', order: 1 },
      { id: 's1', name: 'Todo', probability: '10%', order: 0 },
      { id: 's0', name: 'Backlog', probability: null, order: -1 },
      { id: 's5', name: 'Rejected', probability: 'Lost', order: 4 },
    ]);

    expect(Object.fromEntries(types)).toEqual({
      s0: STATUS_TYPES.backlog,
      s1: STATUS_TYPES.unstarted,
      s2: STATUS_TYPES.started,
      s4: STATUS_TYPES.completed,
      s5: STATUS_TYPES.cancelled,
    });
  });
});

/** A pipeline team with a to do, a done and an archived status, on a board project. */
const placed = () => {
  const target = new Target();

  target.teams.add('pipe-1');
  target.projects.add('board-1');
  target.statuses.set('stage-todo', { teamId: 'pipe-1', type: STATUS_TYPES.unstarted, order: 0 });
  target.statuses.set(doneStatusId('pipe-1'), {
    teamId: 'pipe-1',
    type: STATUS_TYPES.completed,
    order: 1,
  });
  target.statuses.set(archivedStatusId('pipe-1'), {
    teamId: 'pipe-1',
    type: STATUS_TYPES.cancelled,
    order: 2,
  });

  const stages = new Map([
    ['stage-todo', { pipelineId: 'pipe-1', boardId: 'board-1', type: STATUS_TYPES.unstarted }],
  ]);

  return { ctx: contextOf(target), stages, done: new Map<string, string>() };
};

describe('cards', () => {
  it("places a card in its stage's status, its pipeline's team and its board's project", () => {
    const { ctx, stages, done } = placed();

    expect(placeCard(card({}), stages, done, ctx)).toEqual({
      teamId: 'pipe-1',
      statusId: 'stage-todo',
      statusType: STATUS_TYPES.unstarted,
      projectId: 'board-1',
      note: null,
    });
  });

  it('moves a complete card to the done status and an archived open one to the archived status', () => {
    const { ctx, stages, done } = placed();

    expect(placeCard(card({ isComplete: true }), stages, done, ctx)).toMatchObject({
      statusId: doneStatusId('pipe-1'),
      statusType: STATUS_TYPES.completed,
    });

    expect(placeCard(card({ status: 'archived' }), stages, done, ctx)).toMatchObject({
      statusId: archivedStatusId('pipe-1'),
      statusType: STATUS_TYPES.cancelled,
    });
  });

  it('falls back to the stage a card started in, then to the team for cards without a pipeline', () => {
    const { ctx, stages, done } = placed();

    expect(
      placeCard(card({ stageId: 'gone', initialStageId: 'stage-todo' }), stages, done, ctx),
    ).toMatchObject({
      statusId: 'stage-todo',
      note: 'stageId: stage not found, placed by the stage it started in',
    });

    expect(placeCard(card({ stageId: 'gone' }), stages, done, ctx)).toEqual({
      skip: 'stage not found',
    });

    ctx.target.statuses.set(`${ORPHAN_TEAM_ID}/todo`, {
      teamId: ORPHAN_TEAM_ID,
      type: STATUS_TYPES.unstarted,
      order: 0,
    });

    expect(placeCard(card({ stageId: 'gone' }), stages, done, ctx)).toMatchObject({
      teamId: ORPHAN_TEAM_ID,
    });
  });

  it('keeps the number, maps the priority and adds checklists and attachments to the description', () => {
    const { ctx, stages, done } = placed();

    const old = card({
      number: '2024_0123',
      priority: 'Critical',
      description: '<p>Form breaks</p>',
      assignedUserIds: ['merged-user', 'u2'],
      attachments: [{ url: 'https://files.example/a.png', name: 'a <1>.png' }],
      customFieldsData: [
        { field: 'f1', value: 'Cycle 5' },
        { field: 'f2', value: 8 },
        { field: 'f3', value: [] },
        { field: 'f4', value: { nested: true } },
      ],
    });

    const place = placeCard(old, stages, done, ctx);

    if ('skip' in place) throw new Error(place.skip);

    const converted = convertCard(
      old,
      place,
      {
        checklists: [{ title: 'QA', items: [{ content: 'Check <totals>', checked: true }] }],
        customerIds: ['c1', 'c2'],
        companyIds: [],
      },
      ctx,
    );

    if ('skip' in converted) throw new Error(converted.skip);

    expect(converted.row).toMatchObject({
      number: 123,
      priority: 1,
      assigneeId: 'kept-user',
      customerId: 'c1',
      propertiesData: { f1: 'Cycle 5', f2: 8 },
    });

    expect(converted.row.description).toBe(
      '<p>Form breaks</p><h3>QA</h3><ul><li><input type="checkbox" checked><p>Check &lt;totals&gt;</p></li></ul>' +
        '<h3>Хавсралт</h3><ul><li><p><a href="https://files.example/a.png">a &lt;1&gt;.png</a></p></li></ul>',
    );

    expect(converted.dropped).toEqual(
      expect.arrayContaining([
        'assignedUserIds: a task has one assignee, the first is kept',
        'customers: a task has one customer, the first is kept',
        'customFieldsData: a value that is not text, a number, yes/no or a list',
      ]),
    );
  });

  it('gives a card whose number another card has the next number above every number seen, and names an unnamed card by its number', () => {
    const { ctx, stages, done } = placed();

    ctx.target.taskNumbers.reserve('pipe-1', 40);

    const place = placeCard(card({}), stages, done, ctx);

    if ('skip' in place) throw new Error(place.skip);

    const first = convertCard(
      card({ number: 'T_0007' }),
      place,
      { checklists: [], customerIds: [], companyIds: [] },
      ctx,
    );

    const second = convertCard(
      card({ _id: 'card-2', number: 'T_0007' }),
      place,
      { checklists: [], customerIds: [], companyIds: [] },
      ctx,
    );

    const unnamed = convertCard(
      card({ _id: 'card-3', name: '  ', number: 'T_0008' }),
      place,
      { checklists: [], customerIds: [], companyIds: [] },
      ctx,
    );

    expect('row' in first && first.row.number).toBe(7);
    expect('row' in second && second.row.number).toBe(41);
    expect('row' in unnamed && unnamed.row.name).toBe('T_0008');
    expect(cardNumber('SOA_2024_0047')).toBe(47);
    expect(cardNumber(null)).toBeNull();
  });
});

describe('conformities', () => {
  it('keeps one customer and one company, and says why each other link is left out', () => {
    const links = [
      { id: 'l1', from: 'erxes.conformities', type: 'customer', otherId: 'c1' },
      { id: 'l2', from: 'erxes.conformities', type: 'customer', otherId: 'c2' },
      { id: 'l3', from: 'erxes.conformities', type: 'company', otherId: 'gone' },
      { id: 'l4', from: 'erxes.conformities', type: 'deal', otherId: 'd1' },
    ];

    const { customerIds, fates } = contactsOf({ customerIds: [], companyIds: [] }, links, {
      customers: new Set(['c1', 'c2']),
      companies: new Set(),
    });

    expect(customerIds).toEqual(['c1']);
    expect(Object.fromEntries(fates)).toEqual({
      l1: { kept: true },
      l2: { kept: false, reason: 'the task keeps one customer; an earlier one is kept' },
      l3: { kept: false, reason: 'company not found' },
      l4: { kept: false, reason: 'Operation tasks have no deal link' },
    });
  });
});

describe('tags', () => {
  it('merges a tag into the one with the same name and leaves out tag groups', () => {
    const target = new Target();

    target.addTag('t-existing', 'Erkhet');

    const ctx = contextOf(target);
    const claimed = new Set<string>();
    const doc = { createdAt: null, updatedAt: null, from: 'erxes.tags', colorCode: '#16a34a' };

    expect(convertTag({ ...doc, id: 't1', name: 'erkhet' }, claimed, ctx)).toEqual({
      skip: 'merged into the Operation tag with the same name (tasks keep it)',
    });

    expect(
      convertTag({ ...doc, id: 't2', name: 'Issue type', isGroup: true }, claimed, ctx),
    ).toEqual({
      skip: 'tag group: Operation tags have no groups',
    });

    expect(convertTag({ ...doc, id: 't3', name: 'Hosting' }, claimed, ctx)).toMatchObject({
      row: { id: 't3', name: 'Hosting', color: '#16a34a' },
    });

    expect(convertTag({ ...doc, id: 't4', name: 'hosting' }, claimed, ctx)).toHaveProperty('skip');
  });
});

/** A context with one 3.x team and its done status. */
const ready = () => {
  const target = new Target();

  target.teams.add('68c7b3da71837212b43c6a72');
  target.statuses.set('68c7b3da71837212b43c6af7', {
    teamId: '68c7b3da71837212b43c6a72',
    type: STATUS_TYPES.completed,
    order: 0,
  });

  return contextOf(target);
};

const triage = (id: string) =>
  OldTriage.parse({
    _id: id,
    name: 'Blank page',
    teamId: '68c7b3da71837212b43c6a72',
    number: 1,
    status: 6,
    type: 'triage',
  });

const cycle = (id: string) =>
  OldCycle.parse({
    _id: id,
    teamId: '68c7b3da71837212b43c6a72',
    number: 1,
    startDate: new Date('2025-08-31'),
    endDate: new Date('2025-09-14'),
    isActive: true,
    unFinishedTasks: [new ObjectId('68c7b3d971837212b43c6941')],
    statistics: {
      chartData: {
        totalScope: 3,
        chartData: [{ date: '2025-09-01', started: 1, completed: 2 }],
      },
      progress: { totalScope: 3, totalStartedScope: 1, totalCompletedScope: 2 },
      progressByMember: [
        { assigneeId: null, totalScope: 3, totalStartedScope: 1, totalCompletedScope: 2 },
      ],
      progressByProject: [
        {
          projectId: new ObjectId('68c7b3db71837212b43c6b1c'),
          totalScope: 3,
          totalStartedScope: 1,
          totalCompletedScope: 2,
        },
      ],
    },
  });

describe('3.x documents', () => {
  it('copies a task, adds its GitHub issue link to the description and clears a missing project', () => {
    const ctx = ready();

    const converted = convertTask(
      opTask({
        description: '[]',
        githubIssueUrl: 'https://github.com/erxes/erxes/issues/7',
        githubRepoName: 'erxes/erxes',
        githubIssueNumber: 7,
        projectId: new ObjectId('68c7b3db71837212b43c6b1c'),
      }),
      ctx,
    );

    if ('skip' in converted) throw new Error(converted.skip);

    expect(converted.row).toMatchObject({
      id: '68c7b3d971837212b43c6941',
      statusType: STATUS_TYPES.completed,
      projectId: null,
    });
    expect(JSON.parse(converted.row.description ?? '')).toEqual([
      expect.objectContaining({
        type: 'paragraph',
        content: [expect.objectContaining({ href: 'https://github.com/erxes/erxes/issues/7' })],
      }),
    ]);

    expect(converted.dropped).toContain('projectId: not found, cleared');
  });

  it("places a task whose status belongs to another team in the status's team", () => {
    const ctx = ready();

    ctx.target.teams.add('other-team');

    const converted = convertTask(opTask({ teamId: 'other-team' }), ctx);

    expect('row' in converted && converted.row.teamId).toBe('68c7b3da71837212b43c6a72');
    expect('dropped' in converted && converted.dropped).toContain(
      "teamId: its status belongs to another team, placed in the status's team",
    );
  });

  it('renumbers a triage whose number another triage in the team has', () => {
    const ctx = ready();

    ctx.target.triageNumbers.reserve('68c7b3da71837212b43c6a72', 88);

    const first = convertTriage(triage('a'), ctx);
    const second = convertTriage(triage('b'), ctx);

    expect('row' in first && first.row.number).toBe(1);
    expect('row' in second && second.row.number).toBe(89);
  });

  it('reads an old cycle report, whose chart sat under chartData, and keeps one active cycle per team', () => {
    const ctx = ready();

    const first = convertCycle(cycle('a'), ctx);
    const second = convertCycle(cycle('b'), ctx);

    if ('skip' in first || 'skip' in second) throw new Error('skipped');

    expect(first.row.statistics?.chart.totalScope).toBe(3);
    expect(first.row.statistics?.progressByProject[0]?.projectId).toBe('68c7b3db71837212b43c6b1c');
    expect(first.row.unfinishedTaskIds).toEqual(['68c7b3d971837212b43c6941']);
    expect(first.row.isActive).toBe(true);
    expect(second.row).toMatchObject({ isActive: false, number: 2 });
  });
});
