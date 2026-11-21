import { call } from '@orpc/server';
import { describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/core.ts';
import { STATUS_TYPES } from '#/db/schema.ts';
import { router } from '#/router.ts';
import { as, memberOf, newOrg } from '#/test/helpers.ts';

const setup = async () => {
  const lead = memberOf(newOrg(), 'lead');
  const team = await call(router.teams.create, { name: 'QA' }, as(lead));

  return { lead, team };
};

describe('templates', () => {
  it('saves task defaults per team, newest first', async () => {
    const { lead, team } = await setup();
    const other = await call(router.teams.create, { name: 'Ops' }, as(lead));

    await call(
      router.templates.create,
      { teamId: team.id, name: 'Bug', defaults: { priority: 1, estimatePoint: 2 } },
      as(lead),
    );

    const regression = await call(
      router.templates.create,
      { teamId: team.id, name: 'Regression', defaults: { priority: 2 } },
      as(lead),
    );

    await call(
      router.templates.create,
      { teamId: other.id, name: 'Incident', defaults: {} },
      as(lead),
    );

    expect(
      (await call(router.templates.list, { teamId: team.id }, as(lead))).map((row) => row.name),
    ).toEqual(['Regression', 'Bug']);
    expect(await call(router.templates.get, { id: regression.id }, as(lead))).toMatchObject({
      defaults: { priority: 2 },
    });
  });

  it('refuses a start date after the target date, as a task made from it would', async () => {
    const { lead, team } = await setup();

    const defaults = {
      startDate: new Date('2026-12-02T00:00:00Z'),
      targetDate: new Date('2026-12-01T00:00:00Z'),
    };

    await expect(
      call(router.templates.create, { teamId: team.id, name: 'Late', defaults }, as(lead)),
    ).rejects.toMatchObject({ message: 'The start is after the target date' });

    const plain = await call(
      router.templates.create,
      { teamId: team.id, name: 'Plain', defaults: {} },
      as(lead),
    );

    await expect(
      call(router.templates.update, { id: plain.id, defaults }, as(lead)),
    ).rejects.toMatchObject({ message: 'The start is after the target date' });
  });

  it('forgets a deleted status, so tasks made from it still save', async () => {
    const { lead, team } = await setup();

    const review = await call(
      router.statuses.create,
      { teamId: team.id, name: 'In review', color: '#3b82f6', type: STATUS_TYPES.started },
      as(lead),
    );

    const template = await call(
      router.templates.create,
      { teamId: team.id, name: 'Review', defaults: { statusId: review.id, priority: 2 } },
      as(lead),
    );

    await call(router.statuses.remove, { id: review.id }, as(lead));

    expect((await call(router.templates.get, { id: template.id }, as(lead))).defaults).toEqual({
      priority: 2,
    });
  });

  it('updates and removes under the task permissions', async () => {
    const { lead, team } = await setup();

    const template = await call(
      router.templates.create,
      { teamId: team.id, name: 'Bug', defaults: { priority: 1 } },
      as(lead),
    );

    const creator = memberOf(lead.orgId, 'creator', [PERMISSIONS.taskCreate]);

    await expect(
      call(router.templates.update, { id: template.id, name: 'Defect' }, as(creator)),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(
      call(router.templates.remove, { id: template.id }, as(creator)),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });

    expect(
      await call(
        router.templates.update,
        { id: template.id, name: 'Defect', defaults: { priority: 3 } },
        as(lead),
      ),
    ).toMatchObject({ name: 'Defect', defaults: { priority: 3 } });

    await call(router.templates.remove, { id: template.id }, as(lead));

    await expect(call(router.templates.get, { id: template.id }, as(lead))).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('refuses another organisation’s team and hides its templates', async () => {
    const { lead, team } = await setup();
    const stranger = memberOf(newOrg());

    const template = await call(
      router.templates.create,
      { teamId: team.id, name: 'Bug', defaults: {} },
      as(lead),
    );

    await expect(
      call(router.templates.create, { teamId: team.id, name: 'Mine', defaults: {} }, as(stranger)),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(
      call(router.templates.get, { id: template.id }, as(stranger)),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(await call(router.templates.list, { teamId: team.id }, as(stranger))).toEqual([]);
  });
});
