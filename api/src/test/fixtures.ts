import { call } from '@orpc/server';
import { STATUS_TYPES } from '#/db/schema.ts';
import { router } from '#/router.ts';
import { as, memberOf, newOrg } from '#/test/helpers.ts';

const DAY = 86_400_000;

/** A new organisation with one record of each kind, made by its lead. */
export const anOrganisation = async () => {
  const lead = memberOf(newOrg(), 'lead');

  const team = await call(
    router.teams.create,
    { name: 'Core', cycleEnabled: true, triageEnabled: true },
    as(lead),
  );

  const [status] = await call(
    router.statuses.list,
    { teamId: team.id, type: STATUS_TYPES.unstarted },
    as(lead),
  );

  const project = await call(
    router.projects.create,
    { name: 'Launch', teamIds: [team.id] },
    as(lead),
  );

  const milestone = await call(
    router.milestones.create,
    { projectId: project.id, name: 'Beta' },
    as(lead),
  );

  const soon = Date.now() + DAY;

  const cycle = await call(
    router.cycles.create,
    { teamId: team.id, startDate: new Date(soon), endDate: new Date(soon + 7 * DAY) },
    as(lead),
  );

  const task = await call(
    router.tasks.create,
    { teamId: team.id, name: 'Ship it', projectId: project.id, milestoneId: milestone.id },
    as(lead),
  );

  const triage = await call(router.triages.create, { teamId: team.id, name: 'Bug' }, as(lead));

  const template = await call(
    router.templates.create,
    { teamId: team.id, name: 'Bug report', defaults: { priority: 2 } },
    as(lead),
  );

  const tag = await call(router.tags.create, { name: 'Urgent' }, as(lead));

  if (!status) throw new Error('A new team has a to-do status');

  return { lead, team, status, project, milestone, cycle, task, triage, template, tag };
};
