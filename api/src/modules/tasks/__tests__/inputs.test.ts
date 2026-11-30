import { call } from '@orpc/server';
import { describe, expect, it } from 'vite-plus/test';
import { router } from '#/router.ts';
import { encodeCursor } from '#/modules/shared.ts';
import { as, memberOf, newOrg } from '#/test/helpers.ts';

const setup = async () => {
  const lead = memberOf(newOrg(), 'lead');
  const team = await call(router.teams.create, { name: 'Platform' }, as(lead));

  return { lead, team };
};

const BAD_REQUEST = { code: 'BAD_REQUEST' };

describe('what tasks and projects take', () => {
  it('takes field values on create, checked by core; update leaves them to setProperties', async () => {
    const { lead, team } = await setup();
    // As a script might send it: create stores the values core checks; update ignores them.
    const values = { propertiesData: { 'no-such-field': 'anything' } };

    const task = await call(
      router.tasks.create,
      { teamId: team.id, name: 'Ship v2', ...values },
      as(lead),
    );

    const changed = await call(
      router.tasks.update,
      { id: task.id, name: 'Ship v3', ...values },
      as(lead),
    );

    expect([task.propertiesData, changed.propertiesData]).toEqual([
      values.propertiesData,
      values.propertiesData,
    ]);

    const project = await call(
      router.projects.create,
      { name: 'Launch', teamIds: [team.id], ...values },
      as(lead),
    );

    const renamed = await call(
      router.projects.update,
      { id: project.id, name: 'Relaunch', ...values },
      as(lead),
    );

    expect([project.propertiesData, renamed.propertiesData]).toEqual([
      values.propertiesData,
      values.propertiesData,
    ]);
  });

  it('refuses a project that lists a team twice, so the team can still be deleted', async () => {
    const { lead, team } = await setup();

    await expect(
      call(router.projects.create, { name: 'Twice', teamIds: [team.id, team.id] }, as(lead)),
    ).rejects.toMatchObject(BAD_REQUEST);

    const project = await call(
      router.projects.create,
      { name: 'Once', teamIds: [team.id] },
      as(lead),
    );

    await expect(
      call(router.projects.update, { id: project.id, teamIds: [team.id, team.id] }, as(lead)),
    ).rejects.toMatchObject(BAD_REQUEST);
    await call(router.teams.remove, { id: team.id }, as(lead));
  });

  it('refuses a target date before the start, also against the stored start', async () => {
    const { lead, team } = await setup();
    const range = { startDate: new Date('2030-01-05'), targetDate: new Date('2030-01-01') };

    await expect(
      call(router.tasks.create, { teamId: team.id, name: 'Back to front', ...range }, as(lead)),
    ).rejects.toMatchObject(BAD_REQUEST);
    await expect(
      call(
        router.projects.create,
        { name: 'Back to front', teamIds: [team.id], ...range },
        as(lead),
      ),
    ).rejects.toMatchObject(BAD_REQUEST);

    const start = { startDate: range.startDate };

    const task = await call(
      router.tasks.create,
      { teamId: team.id, name: 'T', ...start },
      as(lead),
    );

    const project = await call(
      router.projects.create,
      { name: 'P', teamIds: [team.id], ...start },
      as(lead),
    );

    await expect(
      call(router.tasks.update, { id: task.id, targetDate: range.targetDate }, as(lead)),
    ).rejects.toMatchObject(BAD_REQUEST);
    await expect(
      call(router.projects.update, { id: project.id, targetDate: range.targetDate }, as(lead)),
    ).rejects.toMatchObject(BAD_REQUEST);
  });

  it('refuses a tag that was deleted', async () => {
    const { lead } = await setup();
    const team = await call(router.teams.create, { name: 'Desk', triageEnabled: true }, as(lead));
    const tag = await call(router.tags.create, { name: 'Old' }, as(lead));

    await call(router.tags.remove, { id: tag.id }, as(lead));

    await expect(
      call(router.tasks.create, { teamId: team.id, name: 'T', tagIds: [tag.id] }, as(lead)),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(
      call(router.projects.create, { name: 'P', teamIds: [team.id], tagIds: [tag.id] }, as(lead)),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(
      call(router.triages.create, { teamId: team.id, name: 'R', tagIds: [tag.id] }, as(lead)),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('refuses a cursor whose values don’t fit the sort', async () => {
    const { lead, team } = await setup();

    await call(router.tasks.create, { teamId: team.id, name: 'T' }, as(lead));

    await expect(
      call(
        router.tasks.list,
        { teamId: team.id, sort: 'created', cursor: encodeCursor(['not-a-date', 'x']) },
        as(lead),
      ),
    ).rejects.toMatchObject(BAD_REQUEST);
  });
});
