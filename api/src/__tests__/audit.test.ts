import { call } from '@orpc/server';
import { describe, expect, it } from 'vite-plus/test';
import { AUDIT } from '#/core.ts';
import { router } from '#/router.ts';
import { as, auditOf, memberOf, newOrg } from '#/test/helpers.ts';

const DAY = 86_400_000;

const setup = async () => {
  const orgId = newOrg();
  const lead = memberOf(orgId, 'lead');

  const team = await call(
    router.teams.create,
    { name: 'Platform', memberIds: ['dev'], cycleEnabled: true, triageEnabled: true },
    as(lead),
  );

  return { orgId, lead, team };
};

describe('audit log', () => {
  it('records deleted tasks, one entry each, by who deleted them', async () => {
    const { orgId, lead, team } = await setup();
    const one = await call(router.tasks.create, { teamId: team.id, name: 'One' }, as(lead));
    const two = await call(router.tasks.create, { teamId: team.id, name: 'Two' }, as(lead));
    const three = await call(router.tasks.create, { teamId: team.id, name: 'Three' }, as(lead));

    await call(router.tasks.remove, { id: one.id }, as(lead));
    await call(router.tasks.removeMany, { ids: [two.id, three.id] }, as(lead));

    const entries = await auditOf(orgId);

    expect(entries[0]).toMatchObject({
      action: AUDIT.taskRemoved,
      actor_user_id: 'lead',
      target_id: one.id,
      target_label: 'One',
    });
    // A bulk delete's entries come in no particular order.
    expect(entries.slice(1).map((entry) => [entry.action, entry.target_label])).toEqual(
      expect.arrayContaining([
        [AUDIT.taskRemoved, 'Two'],
        [AUDIT.taskRemoved, 'Three'],
      ]),
    );
    expect(entries).toHaveLength(3);
    expect(await auditOf(newOrg())).toEqual([]);
  });

  it('records nothing when a delete is refused', async () => {
    const { orgId, lead, team } = await setup();

    const project = await call(
      router.projects.create,
      { name: 'Launch', teamIds: [team.id] },
      as(lead),
    );

    await call(
      router.tasks.create,
      { teamId: team.id, name: 'Keeps it', projectId: project.id },
      as(lead),
    );
    await expect(call(router.projects.remove, { id: project.id }, as(lead))).rejects.toMatchObject({
      code: 'CONFLICT',
    });

    expect(await auditOf(orgId)).toEqual([]);
  });

  it('records deleted projects, milestones, cycles, statuses and teams', async () => {
    const { orgId, lead, team } = await setup();

    const project = await call(
      router.projects.create,
      { name: 'Launch', teamIds: [team.id] },
      as(lead),
    );

    const milestone = await call(
      router.milestones.create,
      { projectId: project.id, name: 'Beta', targetDate: new Date('2027-01-15') },
      as(lead),
    );

    const soon = new Date(Date.now() + DAY);

    const cycle = await call(
      router.cycles.create,
      { teamId: team.id, startDate: soon, endDate: new Date(soon.getTime() + 7 * DAY) },
      as(lead),
    );

    const status = await call(
      router.statuses.create,
      { teamId: team.id, name: 'Review', type: 3, color: '#8B5CF6' },
      as(lead),
    );

    await call(router.milestones.remove, { id: milestone.id }, as(lead));
    await call(router.projects.remove, { id: project.id }, as(lead));
    await call(router.cycles.remove, { id: cycle.id }, as(lead));
    await call(router.statuses.remove, { id: status.id }, as(lead));
    await call(router.teams.remove, { id: team.id }, as(lead));

    expect(await auditOf(orgId)).toMatchObject([
      { action: AUDIT.milestoneRemoved, target_type: 'milestone', target_label: 'Beta' },
      { action: AUDIT.projectRemoved, target_type: 'project', target_label: 'Launch' },
      { action: AUDIT.cycleRemoved, target_type: 'cycle', target_label: 'Cycle 1' },
      { action: AUDIT.statusRemoved, target_type: 'status', target_label: 'Review' },
      { action: AUDIT.teamRemoved, target_type: 'team', target_label: 'Platform' },
    ]);
  });

  it('records who joined and left a team, and skips a change that changes nothing', async () => {
    const { orgId, lead, team } = await setup();

    await call(router.teams.addMembers, { id: team.id, memberIds: ['qa'] }, as(lead));
    await call(router.teams.removeMember, { id: team.id, memberId: 'dev' }, as(lead));
    await call(router.teams.setMembers, { id: team.id, memberIds: ['qa', 'pm'] }, as(lead));
    await call(router.teams.setMembers, { id: team.id, memberIds: ['qa', 'pm'] }, as(lead));

    const entries = await auditOf(orgId);

    // The team's creator is a member until the last call replaces the list.
    expect(entries.map((entry) => entry.changes)).toEqual([
      { added: ['qa'], removed: [] },
      { added: [], removed: ['dev'] },
      { added: ['pm'], removed: ['lead'] },
    ]);
    expect(new Set(entries.map((entry) => entry.action))).toEqual(
      new Set([AUDIT.teamMembersChanged]),
    );
  });

  it('records a declined request with its reason, a cycle ended early and a new time zone', async () => {
    const { orgId, lead, team } = await setup();
    const triage = await call(router.triages.create, { teamId: team.id, name: 'Spam' }, as(lead));
    const start = new Date();

    const cycle = await call(
      router.cycles.create,
      { teamId: team.id, startDate: start, endDate: new Date(start.getTime() + 7 * DAY) },
      as(lead),
    );

    await call(router.triages.decline, { id: triage.id, reason: 'Not ours' }, as(lead));
    const { next } = await call(router.cycles.end, { id: cycle.id }, as(lead));
    await call(router.settings.update, { timezone: 'Asia/Ulaanbaatar' }, as(lead));
    await call(router.settings.update, { timezone: 'Asia/Ulaanbaatar' }, as(lead));

    expect(await auditOf(orgId)).toMatchObject([
      {
        action: AUDIT.triageDeclined,
        target_id: triage.id,
        changes: { declineReason: [null, 'Not ours'] },
      },
      { action: AUDIT.cycleEnded, target_id: cycle.id, changes: { nextCycleId: next.id } },
      { action: AUDIT.settingsUpdated, changes: { timezone: ['UTC', 'Asia/Ulaanbaatar'] } },
    ]);
  });
});
