import { call } from '@orpc/server';
import { describe, expect, it } from 'vite-plus/test';
import { PROJECT_STATUSES } from '#/db/projectStatus.ts';
import { STATUS_TYPES } from '#/db/schema.ts';
import { router } from '#/router.ts';

import { as, memberOf, newOrg } from '#/test/helpers.ts';

type ProjectStatus = (typeof PROJECT_STATUSES)[keyof typeof PROJECT_STATUSES];

type ListInput = {
  search?: string;
  status?: 'planned' | 'active' | 'completed';
  projectId?: string;
};

/** Two projects with tasks: Web (one started 3-point task, one done), Docs (one open task). */
const setup = async () => {
  const lead = memberOf(newOrg(), 'lead');
  const team = await call(router.teams.create, { name: 'Web' }, as(lead));
  const statuses = await call(router.statuses.list, { teamId: team.id }, as(lead));
  const status = (type: number) => statuses.find((candidate) => candidate.type === type)?.id;

  const project = (name: string, projectStatus: ProjectStatus = PROJECT_STATUSES.started) =>
    call(router.projects.create, { name, teamIds: [team.id], status: projectStatus }, as(lead));

  const web = await project('Web');
  const docs = await project('Docs');

  const task = (projectId: string, statusType: number, estimatePoint?: number) =>
    call(
      router.tasks.create,
      { teamId: team.id, name: 'x', projectId, statusId: status(statusType), estimatePoint },
      as(lead),
    );

  await task(web.id, STATUS_TYPES.started, 3);
  await task(web.id, STATUS_TYPES.completed);
  await task(docs.id, STATUS_TYPES.backlog);

  return { lead, team, web, docs, project };
};

describe('initiatives', () => {
  it("rolls up its projects' scope and worst open health", async () => {
    const { lead, web, docs, project } = await setup();

    const launch = await call(
      router.initiatives.create,
      { name: 'Q1 launch', status: 'active', projectIds: [web.id, docs.id] },
      as(lead),
    );

    expect(launch).toMatchObject({
      projectCount: 2,
      completedProjectCount: 0,
      health: null,
      progress: { totalScope: 5, totalStartedScope: 3, totalCompletedScope: 1 },
    });

    await call(
      router.projects.postUpdate,
      { projectId: web.id, health: 'onTrack', body: 'Good' },
      as(lead),
    );
    await call(
      router.projects.postUpdate,
      { projectId: docs.id, health: 'atRisk', body: 'Behind' },
      as(lead),
    );

    expect((await call(router.initiatives.get, { id: launch.id }, as(lead))).health).toBe('atRisk');

    // A finished project's health no longer counts.
    await call(
      router.projects.update,
      { id: docs.id, status: PROJECT_STATUSES.completed },
      as(lead),
    );

    const after = await call(router.initiatives.get, { id: launch.id }, as(lead));

    expect(after).toMatchObject({ health: 'onTrack', completedProjectCount: 1 });

    const extra = await project('Extra', PROJECT_STATUSES.planned);

    expect(
      await call(
        router.initiatives.addProjects,
        { id: launch.id, projectIds: [web.id, extra.id] },
        as(lead),
      ),
    ).toEqual({ added: 1 });
    expect(
      await call(router.initiatives.removeProject, { id: launch.id, projectId: web.id }, as(lead)),
    ).toEqual({ removed: true });
    expect(
      await call(router.initiatives.removeProject, { id: launch.id, projectId: web.id }, as(lead)),
    ).toEqual({ removed: false });

    const projects = await call(router.projects.list, { initiativeId: launch.id }, as(lead));

    expect(projects.items.map((item) => item.name).toSorted()).toEqual(['Docs', 'Extra']);
  });

  it('lists active, then planned, then completed; filters by search, status and project', async () => {
    const { lead, web } = await setup();

    const create = (name: string, status: 'planned' | 'active' | 'completed', targetDate?: Date) =>
      call(router.initiatives.create, { name, status, targetDate }, as(lead));

    await create('Done', 'completed');
    await create('Later', 'planned', new Date('2027-06-01'));
    await create('Soon', 'planned', new Date('2027-02-01'));

    const now = await create('Now', 'active');

    await call(router.initiatives.addProjects, { id: now.id, projectIds: [web.id] }, as(lead));

    const names = async (input: ListInput = {}) =>
      (await call(router.initiatives.list, input, as(lead))).map((item) => item.name);

    expect(await names()).toEqual(['Now', 'Soon', 'Later', 'Done']);
    expect(await names({ search: 'oo' })).toEqual(['Soon']);
    expect(await names({ status: 'planned' })).toEqual(['Soon', 'Later']);
    expect(await names({ projectId: web.id })).toEqual(['Now']);
  });

  it('keeps projects when an initiative or link goes, and drops links with a project', async () => {
    const { lead, web, project } = await setup();
    const empty = await project('Empty');

    const goal = await call(
      router.initiatives.create,
      { name: 'Goal', projectIds: [web.id, empty.id] },
      as(lead),
    );

    await call(router.projects.remove, { id: empty.id }, as(lead));
    expect((await call(router.initiatives.get, { id: goal.id }, as(lead))).projectCount).toBe(1);

    await call(router.initiatives.remove, { id: goal.id }, as(lead));
    await expect(call(router.initiatives.get, { id: goal.id }, as(lead))).rejects.toThrow(
      /initiative/,
    );
    expect((await call(router.projects.get, { id: web.id }, as(lead))).name).toBe('Web');
  });

  it('refuses unknown projects, duplicate ids and an empty name', async () => {
    const { lead, web } = await setup();

    await expect(
      call(router.initiatives.create, { name: 'Bad', projectIds: ['missing'] }, as(lead)),
    ).rejects.toThrow(/project/);
    await expect(
      call(router.initiatives.create, { name: 'Bad', projectIds: [web.id, web.id] }, as(lead)),
    ).rejects.toThrow('Input validation failed');
    await expect(call(router.initiatives.create, { name: ' ' }, as(lead))).rejects.toThrow(
      'Input validation failed',
    );
    await expect(
      call(router.initiatives.update, { id: 'missing', name: 'x' }, as(lead)),
    ).rejects.toThrow(/initiative/);
  });

  it('keeps one organisation from seeing or linking another’s', async () => {
    const { lead, web } = await setup();
    const other = memberOf(newOrg(), 'other');
    const goal = await call(router.initiatives.create, { name: 'Ours' }, as(lead));

    expect(await call(router.initiatives.list, {}, as(other))).toEqual([]);
    await expect(call(router.initiatives.get, { id: goal.id }, as(other))).rejects.toThrow(
      'No such initiative',
    );

    const theirs = await call(router.initiatives.create, { name: 'Theirs' }, as(other));

    await expect(
      call(router.initiatives.addProjects, { id: theirs.id, projectIds: [web.id] }, as(other)),
    ).rejects.toThrow(/project/);
  });
});
