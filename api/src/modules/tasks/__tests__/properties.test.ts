import { call, ORPCError } from '@orpc/server';
import { describe, expect, it } from 'vite-plus/test';
import { TIMELINES } from '#/core.ts';
import { EVENTS } from '#/events.ts';
import { withOrg } from '#/db/client.ts';
import { type CheckProperties, patchProperties } from '#/modules/properties.ts';
import { getTask } from '#/modules/tasks/queries.ts';
import { updateTask } from '#/modules/tasks/service.ts';
import { router } from '#/router.ts';
import { coreChecks, createRequired } from '#/test/core.ts';
import { as, eventsOf, memberOf, newOrg } from '#/test/helpers.ts';

/** Core's `dataValues.check` as core answers it: the current values with the patch applied. */
const applies: CheckProperties = async ({ current, patch }) => ({
  values: Object.fromEntries(
    Object.entries({ ...current, ...patch }).flatMap(([field, value]) =>
      value === null ? [] : [[field, value]],
    ),
  ),
});

const setup = async () => {
  const lead = memberOf(newOrg(), 'lead');
  const team = await call(router.teams.create, { name: 'Platform' }, as(lead));
  const task = await call(router.tasks.create, { teamId: team.id, name: 'Ship v2' }, as(lead));

  /** Patches the task's values as `setProperties` does, with `check` standing in for core. */
  const patch = (values: Parameters<CheckProperties>[0]['patch'], check = applies) =>
    patchProperties(
      lead,
      { recordType: TIMELINES.task, patch: values, check },
      {
        read: async (tx) => {
          const row = await getTask(tx, task.id);

          return { data: row.propertiesData, appliesTo: { team: [row.teamId] } };
        },
        save: async (tx, propertiesData) =>
          (await updateTask(tx, lead, task.id, { propertiesData })).propertiesData,
      },
    );

  return { lead, task, patch };
};

describe('task properties', () => {
  it('creates a task with the fields’ values core checked, telling it the create form asked', async () => {
    const lead = memberOf(newOrg(), 'lead');
    const team = await call(router.teams.create, { name: 'Platform' }, as(lead));

    const project = await call(
      router.projects.create,
      { name: 'Launch', teamIds: [team.id] },
      as(lead),
    );

    coreChecks.length = 0;

    const task = await call(
      router.tasks.create,
      {
        teamId: team.id,
        name: 'Ship v2',
        projectId: project.id,
        propertiesData: { size: 'M', gone: null },
      },
      as(lead),
    );

    expect(task.propertiesData).toEqual({ size: 'M' });
    expect(coreChecks).toMatchObject([
      {
        recordType: TIMELINES.task,
        create: true,
        userId: lead.userId,
        appliesTo: { team: [team.id], project: [project.id] },
        patch: { size: 'M', gone: null },
      },
    ]);
    coreChecks.length = 0;
  });

  it('refuses a create that leaves a field core requires on it empty', async () => {
    const lead = memberOf(newOrg(), 'lead');
    const team = await call(router.teams.create, { name: 'Platform' }, as(lead));

    createRequired.add('size');

    try {
      await expect(
        call(router.tasks.create, { teamId: team.id, name: 'Ship v2' }, as(lead)),
      ).rejects.toMatchObject({ code: 'BAD_REQUEST', message: 'size is required' });
    } finally {
      createRequired.delete('size');
    }
  });

  it('reads the stored values by field id, composite ones too, leaving out cleared ones', async () => {
    const { lead, task } = await setup();

    // Stored as an older save may have left it.
    await withOrg(lead.orgId, (tx) =>
      updateTask(tx, lead, task.id, {
        propertiesData: {
          size: 'L',
          tags: ['a', 'b'],
          office: { city: 'Ulaanbaatar' },
          gone: null,
        },
      }),
    );

    expect(await call(router.tasks.properties, { id: task.id }, as(lead))).toEqual({
      size: 'L',
      tags: ['a', 'b'],
      office: { city: 'Ulaanbaatar' },
    });
  });

  it('saves what core answers for the patched fields and tells the timeline', async () => {
    const { lead, patch } = await setup();

    await patch({ size: 'M', due: '2026-12-01' });

    expect(await patch({ size: null, points: 3 })).toEqual({ due: '2026-12-01', points: 3 });
    expect(await eventsOf(lead.orgId, EVENTS.taskChanged)).toContainEqual(
      expect.objectContaining({ summary: 'Changed the properties of Ship v2' }),
    );
  });

  it('keeps a field another save wrote while core was checking', async () => {
    const { lead, task, patch } = await setup();

    const saved = await patch({ size: 'S' }, async (input) => {
      await withOrg(lead.orgId, (tx) =>
        updateTask(tx, lead, task.id, { propertiesData: { owner: 'ops' } }),
      );

      return applies(input);
    });

    expect(saved).toEqual({ owner: 'ops', size: 'S' });
  });

  it('tells core who changes it and what the record is in, so a group limited to other teams is skipped', async () => {
    const { lead, task, patch } = await setup();
    const asked: Parameters<CheckProperties>[0][] = [];

    await patch({ size: 'L' }, async (input) => {
      asked.push(input);

      return applies(input);
    });

    expect(asked).toMatchObject([
      {
        recordType: TIMELINES.task,
        userId: lead.userId,
        appliesTo: { team: [task.teamId] },
        patch: { size: 'L' },
      },
    ]);
  });

  it('passes core’s refusal on with its status, code and data', async () => {
    const { patch } = await setup();

    const refusal = new ORPCError('INVALID_INPUT', {
      status: 400,
      message: 'size takes S, M or L',
      data: { issues: [{ path: ['patch', 'size'], message: 'size takes S, M or L' }] },
    });

    await expect(patch({ size: 'XXL' }, () => Promise.reject(refusal))).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_INPUT',
      message: 'size takes S, M or L',
      data: { issues: [{ path: ['patch', 'size'], message: 'size takes S, M or L' }] },
    });
  });

  it('answers 503 when core can’t be reached, fails, or refuses the plugin’s token', async () => {
    const { patch } = await setup();

    const failures = [
      new TypeError('fetch failed'),
      new ORPCError('INTERNAL_SERVER_ERROR', { status: 500 }),
      new ORPCError('UNAUTHORIZED', { status: 401 }),
    ];

    await Promise.all(
      failures.map((failure) =>
        expect(patch({ size: 'L' }, () => Promise.reject(failure))).rejects.toMatchObject({
          status: 503,
          code: 'SERVICE_UNAVAILABLE',
        }),
      ),
    );
  });
});
