import { call } from '@orpc/server';
import { describe, expect, it } from 'vite-plus/test';
import { EVENTS } from '#/core.ts';
import { router } from '#/router.ts';
import { as, eventsOf, memberOf, newOrg } from '#/test/helpers.ts';

describe('notes', () => {
  it('notifies those mentioned, except the author, with a link to the record', async () => {
    const lead = memberOf(newOrg(), 'lead');
    const team = await call(router.teams.create, { name: 'Ops' }, as(lead));
    const task = await call(router.tasks.create, { teamId: team.id, name: 'Deploy' }, as(lead));

    await call(
      router.notes.create,
      { contentType: 'task', contentId: task.id, content: 'Ready?', mentions: ['lead', 'ops'] },
      as(lead),
    );

    const [mention] = await eventsOf(lead.orgId, EVENTS.noteMentioned);

    expect(mention?.notify).toEqual({
      userIds: ['ops'],
      title: 'You were mentioned on Deploy',
      link: `/operation/team/${team.id}/tasks/${task.id}`,
    });
  });

  it('lets only the author change or delete a note, and deleting drops its history line', async () => {
    const lead = memberOf(newOrg(), 'lead');
    const other = memberOf(lead.orgId, 'other');
    const team = await call(router.teams.create, { name: 'Ops' }, as(lead));
    const task = await call(router.tasks.create, { teamId: team.id, name: 'Deploy' }, as(lead));

    const note = await call(
      router.notes.create,
      { contentType: 'task', contentId: task.id, content: 'v1' },
      as(lead),
    );

    await expect(
      call(router.notes.update, { id: note.id, content: 'mine' }, as(other)),
    ).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });
    await expect(call(router.notes.remove, { id: note.id }, as(other))).rejects.toMatchObject({
      code: 'BAD_REQUEST',
    });

    expect(await call(router.notes.update, { id: note.id, content: 'v2' }, as(lead))).toMatchObject(
      { content: 'v2' },
    );
    await call(router.notes.remove, { id: note.id }, as(lead));
    expect((await call(router.activities.list, { contentId: task.id }, as(lead))).items).toEqual(
      [],
    );
  });

  it('refuses notes on records of another organisation', async () => {
    const lead = memberOf(newOrg(), 'lead');
    const team = await call(router.teams.create, { name: 'Ops' }, as(lead));
    const task = await call(router.tasks.create, { teamId: team.id, name: 'Deploy' }, as(lead));

    await expect(
      call(
        router.notes.create,
        { contentType: 'task', contentId: task.id, content: 'hi' },
        as(memberOf(newOrg())),
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
