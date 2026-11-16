import { call } from '@orpc/server';
import { describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/core.ts';
import { router } from '#/router.ts';
import { as, memberOf, newOrg } from '#/test/helpers.ts';

const setup = async () => {
  const lead = memberOf(newOrg(), 'lead');
  const team = await call(router.teams.create, { name: 'Platform' }, as(lead));
  const other = await call(router.teams.create, { name: 'Design' }, as(lead));
  const tag = await call(router.tags.create, { name: 'Bug' }, as(lead));

  const project = await call(
    router.projects.create,
    { name: 'Launch', teamIds: [team.id] },
    as(lead),
  );

  return { lead, team, other, tag, project };
};

describe('task import and export', () => {
  it('imports rows by their names, numbering them, and lists the rows it could not use', async () => {
    const { lead, team, tag, project } = await setup();

    const result = await call(
      router.tasks.import,
      {
        teamId: team.id,
        rows: [
          {
            line: 2,
            name: 'Fix sign-in',
            statusName: ' in PROGRESS ',
            priority: 1,
            assigneeId: 'user-ann',
            projectName: 'launch',
            tagNames: ['bug', 'nope'],
            startDate: new Date('2026-11-01'),
            targetDate: new Date('2026-11-20'),
            estimatePoint: 3,
          },
          { line: 3, name: 'Write docs' },
          { line: 4, name: 'Odd status', statusName: 'Someday' },
          { line: 5, name: 'Elsewhere', projectName: 'Rebrand' },
          {
            line: 6,
            name: 'Backwards',
            startDate: new Date('2026-12-01'),
            targetDate: new Date('2026-11-01'),
          },
        ],
      },
      as(lead),
    );

    expect(result).toEqual({
      created: 2,
      errors: [
        { line: 4, message: 'No status named "Someday"' },
        { line: 5, message: 'No project named "Rebrand" in the team' },
        { line: 6, message: 'The start is after the target date' },
      ],
    });

    const { items, nextCursor } = await call(
      router.tasks.export,
      { teamId: team.id, limit: 1 },
      as(lead),
    );

    // Newest first, a page at a time.
    expect(items).toMatchObject([{ name: 'Write docs', status: 'Todo', project: null, tags: [] }]);
    expect(nextCursor).toBe(items[0]?.id);

    const next = await call(
      router.tasks.export,
      { teamId: team.id, cursor: nextCursor ?? undefined },
      as(lead),
    );

    expect(next.nextCursor).toBeNull();
    expect(next.items).toMatchObject([
      {
        name: 'Fix sign-in',
        team: 'Platform',
        status: 'In progress',
        priority: 1,
        assigneeId: 'user-ann',
        project: project.name,
        tags: [tag.name],
        estimatePoint: 3,
      },
    ]);
    expect(new Set([items[0]?.number, next.items[0]?.number])).toEqual(new Set([1, 2]));
  });

  it('keeps a team’s project out of another team’s import, and needs the create permission', async () => {
    const { lead, other } = await setup();

    const result = await call(
      router.tasks.import,
      { teamId: other.id, rows: [{ line: 2, name: 'Move', projectName: 'Launch' }] },
      as(lead),
    );

    expect(result.errors).toEqual([{ line: 2, message: 'No project named "Launch" in the team' }]);

    const viewer = memberOf(lead.orgId, 'viewer', [PERMISSIONS.taskView]);

    await expect(
      call(router.tasks.import, { teamId: other.id, rows: [{ line: 2, name: 'X' }] }, as(viewer)),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});

describe('project import', () => {
  it('imports projects into the teams a row names, or the page’s team', async () => {
    const { lead, team, other } = await setup();

    const result = await call(
      router.projects.import,
      {
        teamIds: [team.id],
        rows: [
          { line: 2, name: 'Redesign', teamNames: ['design', 'Platform'], tagNames: ['bug'] },
          { line: 3, name: 'Docs site', status: 1, priority: 2 },
          { line: 4, name: 'Lost', teamNames: ['Marketing'] },
        ],
      },
      as(lead),
    );

    expect(result).toEqual({
      created: 2,
      errors: [{ line: 4, message: 'No team named "Marketing"' }],
    });

    const { items } = await call(
      router.projects.list,
      { teamIds: [other.id], search: 'Redesign' },
      as(lead),
    );

    expect(items[0]?.teamIds.toSorted()).toEqual([team.id, other.id].toSorted());

    const docs = await call(router.projects.list, { search: 'Docs site' }, as(lead));

    expect(docs.items[0]).toMatchObject({ teamIds: [team.id], status: 1, priority: 2 });
  });
});
