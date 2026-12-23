import {
  type AnyProcedure,
  call,
  isProcedure,
  ORPCError,
  resolveContractProcedures,
} from '@orpc/server';
import { describe, expect, it } from 'vite-plus/test';
import { PERMISSIONS } from '#/core.ts';
import { router } from '#/router.ts';
import { as, memberOf, newOrg } from '#/test/helpers.ts';

// Every procedure, found by walking the router, so a new one is covered the day it lands.
const procedures: [string, AnyProcedure][] = [];

await resolveContractProcedures({ router, path: [] }, ({ contract, path }) => {
  if (isProcedure(contract)) procedures.push([path.join('.'), contract]);
});

const P = PERMISSIONS;

/** The permission each procedure needs, and whether it reads or changes: the spec the walk checks. */
const SPEC: Record<string, { permission: string; change: boolean }> = {};

const read = (permission: string, ...paths: string[]) => {
  for (const path of paths) SPEC[path] = { permission, change: false };
};

const change = (permission: string, ...paths: string[]) => {
  for (const path of paths) SPEC[path] = { permission, change: true };
};

read(P.teamView, 'teams.list', 'teams.get', 'teams.members', 'settings.me', 'settings.get');

change(P.teamCreate, 'teams.create');

change(P.teamUpdate, 'teams.update');

change(P.teamRemove, 'teams.remove');

change(P.teamMembers, 'teams.setMembers', 'teams.addMembers', 'teams.removeMember');

read(P.statusView, 'statuses.list');

change(P.statusManage, 'statuses.create', 'statuses.update', 'statuses.reorder', 'statuses.remove');

read(
  P.taskView,
  'tasks.list',
  'tasks.counts',
  'tasks.schedule',
  'tasks.get',
  'tasks.properties',
  'tasks.export',
  'tasks.summaries',
  'tasks.byIds',
  'tasks.relations',
  'tasks.subscribers',
);

// Following a task is the member's own choice: seeing tasks is enough.
change(P.taskView, 'tasks.subscribe', 'tasks.unsubscribe');

read(
  P.taskView,
  'time.entries',
  'time.running',
  'time.report',
  'tasks.recurrence',
  'tasks.insights',
);

change(P.taskUpdate, 'tasks.repeat', 'tasks.stopRepeating');

// Each member changes their own time; time.manage, checked inside, reaches anyone's.
change(P.timeLog, 'time.start', 'time.stop', 'time.log', 'time.update', 'time.remove');

read(P.taskView, 'templates.list', 'templates.get', 'tags.list');

change(P.taskCreate, 'tasks.create', 'tasks.import', 'templates.create');

change(
  P.taskUpdate,
  'tasks.update',
  'tasks.updateMany',
  'tasks.setProperties',
  'tasks.relate',
  'tasks.unrelate',
  'tasks.archive',
  'tasks.restore',
  'tasks.move',
  'templates.update',
);

change(P.taskRemove, 'tasks.remove', 'tasks.removeMany', 'templates.remove');

read(P.triageView, 'tasks.triage');

change(P.triageCreate, 'tasks.request');

change(P.triageUpdate, 'tasks.decline', 'tasks.markDuplicate', 'tasks.snooze');

change(P.triageConvert, 'tasks.accept');

read(
  P.projectView,
  'projects.list',
  'projects.counts',
  'projects.summaries',
  'projects.get',
  'projects.convertedFrom',
  'projects.progress',
  'projects.chart',
  'projects.properties',
  'projects.updates',
  'initiatives.list',
  'initiatives.get',
);

change(P.projectCreate, 'projects.create', 'projects.import', 'initiatives.create');

change(
  P.projectUpdate,
  'projects.update',
  'projects.setProperties',
  'projects.postUpdate',
  'projects.editUpdate',
  'projects.removeUpdate',
  'initiatives.update',
  'initiatives.addProjects',
  'initiatives.removeProject',
);

change(P.projectRemove, 'projects.remove', 'initiatives.remove');

read(P.milestoneView, 'milestones.list', 'milestones.get', 'milestones.progress');

change(P.milestoneManage, 'milestones.create', 'milestones.update', 'milestones.remove');

read(
  P.cycleView,
  'cycles.list',
  'cycles.open',
  'cycles.get',
  'cycles.progress',
  'cycles.summaries',
);

change(P.cycleManage, 'cycles.create', 'cycles.update', 'cycles.remove', 'cycles.start');

change(P.cycleEnd, 'cycles.end');

change(P.tagManage, 'tags.create', 'tags.update', 'tags.remove');

change(P.settingsManage, 'settings.update');

read(P.teamView, 'github.get');

read(P.githubManage, 'github.repositories');

change(
  P.githubManage,
  'github.connect',
  'github.update',
  'github.disconnect',
  'github.addRepo',
  'github.updateRepo',
  'github.removeRepo',
);

read(P.taskView, 'github.taskLinks');

change(P.taskUpdate, 'github.createIssue', 'github.link', 'github.unlink');

const specOf = (path: string) => {
  const spec = SPEC[path];

  if (!spec) throw new Error(`${path} is missing from SPEC`);

  return spec;
};

/** The error code a call ends with, or `ok`. The input is empty: checks run before parsing it. */
const outcome = (procedure: AnyProcedure, member: ReturnType<typeof memberOf>) =>
  call(procedure, {}, as(member)).then(
    () => 'ok',
    (error: unknown) => (error instanceof ORPCError ? String(error.code) : 'thrown'),
  );

/** A member whose organisation left the plan: they still read and export, and change nothing. */
const readOnly = () => ({
  ...memberOf(newOrg()),
  access: 'read_only' as const,
  canChange: () => false,
});

describe('every procedure', () => {
  it('is in the spec, and the spec names only procedures', () => {
    expect(procedures.map(([path]) => path).toSorted()).toEqual(Object.keys(SPEC).toSorted());
  });

  it('names permissions the manifest declares', () => {
    const declared = new Set<string>(Object.values(PERMISSIONS));

    expect(Object.values(SPEC).filter(({ permission }) => !declared.has(permission))).toEqual([]);
  });

  it.each(procedures)('%s refuses a member without its permission', async (path, procedure) => {
    const others = Object.values(PERMISSIONS).filter(
      (action) => action !== specOf(path).permission,
    );

    expect(await outcome(procedure, memberOf(newOrg(), 'someone', others))).toBe('FORBIDDEN');
  });

  it.each(procedures)('%s lets a member with only its permission past', async (path, procedure) => {
    const only = memberOf(newOrg(), 'someone', [specOf(path).permission]);

    expect(await outcome(procedure, only)).not.toBe('FORBIDDEN');
  });

  it.each(procedures.filter(([path]) => specOf(path).change))(
    '%s refuses a change while the plan is read-only',
    async (_path, procedure) => {
      expect(await outcome(procedure, readOnly())).toBe('FORBIDDEN');
    },
  );

  it.each(procedures.filter(([path]) => !specOf(path).change))(
    '%s still reads while the plan is read-only',
    async (_path, procedure) => {
      expect(await outcome(procedure, readOnly())).not.toBe('FORBIDDEN');
    },
  );
});
