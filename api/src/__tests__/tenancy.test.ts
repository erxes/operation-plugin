import { call } from '@orpc/server';
import { describe, expect, it } from 'vite-plus/test';
import { withOrg } from '#/db/client.ts';
import { STATUS_TYPES, tasks } from '#/db/schema.ts';
import { router } from '#/router.ts';
import { anOrganisation } from '#/test/fixtures.ts';
import { as, memberOf, newOrg } from '#/test/helpers.ts';

describe('another organisation', () => {
  it('finds none of an organisation’s records, by any procedure that takes their ids', async () => {
    const a = await anOrganisation();
    const outsider = memberOf(newOrg(), 'outsider');
    const by = as(outsider);
    const row = { line: 1, name: 'Row' };

    const calls: [string, () => Promise<unknown>][] = [
      ['teams.get', () => call(router.teams.get, { id: a.team.id }, by)],
      ['teams.update', () => call(router.teams.update, { id: a.team.id, name: 'Mine' }, by)],
      ['teams.remove', () => call(router.teams.remove, { id: a.team.id }, by)],
      [
        'teams.setMembers',
        () => call(router.teams.setMembers, { id: a.team.id, memberIds: [] }, by),
      ],
      [
        'teams.addMembers',
        () => call(router.teams.addMembers, { id: a.team.id, memberIds: ['outsider'] }, by),
      ],
      [
        'teams.removeMember',
        () => call(router.teams.removeMember, { id: a.team.id, memberId: a.lead.userId }, by),
      ],
      [
        'statuses.create',
        () =>
          call(
            router.statuses.create,
            { teamId: a.team.id, name: 'Mine', color: '#000000', type: STATUS_TYPES.started },
            by,
          ),
      ],
      [
        'statuses.update',
        () => call(router.statuses.update, { id: a.status.id, name: 'Mine' }, by),
      ],
      ['statuses.remove', () => call(router.statuses.remove, { id: a.status.id }, by)],
      ['tasks.get', () => call(router.tasks.get, { id: a.task.id }, by)],
      ['tasks.create', () => call(router.tasks.create, { teamId: a.team.id, name: 'Mine' }, by)],
      ['tasks.update', () => call(router.tasks.update, { id: a.task.id, name: 'Mine' }, by)],
      ['tasks.remove', () => call(router.tasks.remove, { id: a.task.id }, by)],
      ['tasks.properties', () => call(router.tasks.properties, { id: a.task.id }, by)],
      [
        'tasks.setProperties',
        () => call(router.tasks.setProperties, { id: a.task.id, patch: {} }, by),
      ],
      ['tasks.import', () => call(router.tasks.import, { teamId: a.team.id, rows: [row] }, by)],
      ['tasks.request', () => call(router.tasks.request, { teamId: a.team.id, name: 'Mine' }, by)],
      [
        'tasks.decline',
        () => call(router.tasks.decline, { id: a.triage.id, reason: 'Not ours' }, by),
      ],
      ['tasks.accept', () => call(router.tasks.accept, { id: a.triage.id }, by)],
      [
        'tasks.markDuplicate',
        () => call(router.tasks.markDuplicate, { id: a.triage.id, taskId: a.task.id }, by),
      ],
      ['tasks.snooze', () => call(router.tasks.snooze, { id: a.triage.id, until: null }, by)],
      ['projects.get', () => call(router.projects.get, { id: a.project.id }, by)],
      [
        'projects.create',
        () => call(router.projects.create, { name: 'Mine', teamIds: [a.team.id] }, by),
      ],
      [
        'projects.update',
        () => call(router.projects.update, { id: a.project.id, name: 'Mine' }, by),
      ],
      ['projects.remove', () => call(router.projects.remove, { id: a.project.id }, by)],
      ['projects.progress', () => call(router.projects.progress, { id: a.project.id }, by)],
      ['projects.chart', () => call(router.projects.chart, { id: a.project.id }, by)],
      ['projects.properties', () => call(router.projects.properties, { id: a.project.id }, by)],
      [
        'projects.setProperties',
        () => call(router.projects.setProperties, { id: a.project.id, patch: {} }, by),
      ],
      ['milestones.get', () => call(router.milestones.get, { id: a.milestone.id }, by)],
      [
        'milestones.create',
        () => call(router.milestones.create, { projectId: a.project.id, name: 'Mine' }, by),
      ],
      [
        'milestones.update',
        () => call(router.milestones.update, { id: a.milestone.id, name: 'Mine' }, by),
      ],
      ['milestones.remove', () => call(router.milestones.remove, { id: a.milestone.id }, by)],
      [
        'milestones.progress',
        () => call(router.milestones.progress, { projectId: a.project.id }, by),
      ],
      ['cycles.get', () => call(router.cycles.get, { id: a.cycle.id }, by)],
      [
        'cycles.create',
        () =>
          call(
            router.cycles.create,
            { teamId: a.team.id, startDate: a.cycle.startDate, endDate: a.cycle.endDate },
            by,
          ),
      ],
      ['cycles.update', () => call(router.cycles.update, { id: a.cycle.id, name: 'Mine' }, by)],
      ['cycles.remove', () => call(router.cycles.remove, { id: a.cycle.id }, by)],
      ['cycles.start', () => call(router.cycles.start, { id: a.cycle.id }, by)],
      ['cycles.end', () => call(router.cycles.end, { id: a.cycle.id }, by)],
      ['cycles.progress', () => call(router.cycles.progress, { id: a.cycle.id }, by)],
      ['templates.get', () => call(router.templates.get, { id: a.template.id }, by)],
      [
        'templates.create',
        () => call(router.templates.create, { teamId: a.team.id, name: 'Mine', defaults: {} }, by),
      ],
      [
        'templates.update',
        () => call(router.templates.update, { id: a.template.id, name: 'Mine' }, by),
      ],
      ['templates.remove', () => call(router.templates.remove, { id: a.template.id }, by)],
      ['tags.update', () => call(router.tags.update, { id: a.tag.id, name: 'Mine' }, by)],
      ['tags.remove', () => call(router.tags.remove, { id: a.tag.id }, by)],
    ];

    const outcomes = await Promise.all(
      calls.map(async ([name, run]) => [
        name,
        await run().then(
          () => 'answered',
          (error: unknown) => (error instanceof Error && 'code' in error ? error.code : error),
        ),
      ]),
    );

    expect(outcomes.filter(([, code]) => code !== 'NOT_FOUND')).toEqual([]);
  });

  it('lists and counts nothing of an organisation’s', async () => {
    const a = await anOrganisation();
    const by = as(memberOf(newOrg(), 'outsider'));

    expect(await call(router.teams.list, {}, by)).toEqual([]);
    expect(await call(router.teams.members, { teamIds: [a.team.id] }, by)).toEqual([]);
    expect(await call(router.statuses.list, { teamId: a.team.id }, by)).toEqual([]);
    expect(await call(router.tasks.list, { teamId: a.team.id }, by)).toMatchObject({
      items: [],
      totalCount: 0,
    });
    expect(await call(router.tasks.export, { teamId: a.team.id }, by)).toEqual({
      items: [],
      nextCursor: null,
    });
    expect(await call(router.tasks.removeMany, { ids: [a.task.id] }, by)).toEqual({ ids: [] });
    expect(
      await call(router.tasks.updateMany, { ids: [a.task.id], changes: { priority: 1 } }, by),
    ).toEqual([]);
    expect(await call(router.tasks.triage, { teamId: a.team.id }, by)).toMatchObject({
      items: [],
      totalCount: 0,
    });
    expect(await call(router.projects.list, {}, by)).toMatchObject({ items: [], totalCount: 0 });
    expect(await call(router.projects.summaries, { ids: [a.project.id] }, by)).toEqual([]);
    expect(await call(router.projects.convertedFrom, { taskId: a.task.id }, by)).toBeNull();
    expect(await call(router.milestones.list, { projectId: a.project.id }, by)).toMatchObject({
      items: [],
    });
    expect(await call(router.cycles.list, { teamId: a.team.id }, by)).toMatchObject({ items: [] });
    expect(await call(router.cycles.open, { teamId: a.team.id }, by)).toEqual([]);
    expect(await call(router.cycles.summaries, { teamId: a.team.id }, by)).toEqual([]);
    expect(await call(router.templates.list, { teamId: a.team.id }, by)).toEqual([]);
    expect(await call(router.tags.list, {}, by)).toEqual([]);
    expect(
      await call(
        router.projects.import,
        { teamIds: [a.team.id], rows: [{ line: 1, name: 'P' }] },
        by,
      ),
    ).toEqual({ created: 0, errors: [{ line: 1, message: 'The project needs a team' }] });
  });

  it('leaves the organisation’s records as they were', async () => {
    const a = await anOrganisation();
    const by = as(memberOf(newOrg(), 'outsider'));

    await Promise.allSettled([
      call(router.teams.update, { id: a.team.id, name: 'Mine' }, by),
      call(router.tasks.update, { id: a.task.id, name: 'Mine' }, by),
      call(router.tasks.updateMany, { ids: [a.task.id], changes: { priority: 1 } }, by),
      call(router.tasks.removeMany, { ids: [a.task.id] }, by),
      call(router.projects.remove, { id: a.project.id }, by),
      call(router.tags.remove, { id: a.tag.id }, by),
    ]);

    const own = as(a.lead);

    expect(await call(router.teams.get, { id: a.team.id }, own)).toMatchObject({ name: 'Core' });
    expect(await call(router.tasks.get, { id: a.task.id }, own)).toMatchObject({
      name: 'Ship it',
      priority: 0,
    });
    expect(await call(router.projects.get, { id: a.project.id }, own)).toMatchObject({
      name: 'Launch',
    });
    expect(await call(router.tags.list, {}, own)).toMatchObject([{ name: 'Urgent' }]);
  });

  it('can’t store a row pointing at another organisation’s team, status or project', async () => {
    const a = await anOrganisation();
    const orgId = newOrg();

    // Straight to the table, past the procedures' checks: the foreign keys include org_id.
    const insert = (values: Partial<typeof tasks.$inferInsert>) =>
      withOrg(orgId, (tx) =>
        tx.insert(tasks).values({
          orgId,
          teamId: a.team.id,
          statusId: a.status.id,
          statusType: STATUS_TYPES.unstarted,
          number: 1000,
          name: 'Planted',
          ...values,
        }),
      );

    await expect(insert({})).rejects.toMatchObject({ cause: { code: '23503' } });
    await expect(insert({ projectId: a.project.id })).rejects.toMatchObject({
      cause: { code: '23503' },
    });
  });
});
