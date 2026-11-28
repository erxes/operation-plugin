import { call } from '@orpc/server';
import { describe, expect, it } from 'vite-plus/test';
import { withOrg } from '#/db/client.ts';
import { OBJECTS } from '#/objects.ts';
import { updateProject } from '#/modules/projects/projects.ts';
import { updateTask } from '#/modules/tasks/service.ts';
import { router } from '#/router.ts';
import { as, memberOf, newOrg } from '#/test/helpers.ts';
import { CATEGORY, columnsOf, rowsOf } from '#/test/views.ts';

// Core's Data Extensions read tasks' and projects' values and own columns from these views
// (the manifest's `objects`), and refuse one without `id`, a declared column or `custom_fields`.

/** An organisation with a task in a project, each with a stored value. */
const make = async () => {
  const lead = memberOf(newOrg(), 'lead');
  const team = await call(router.teams.create, { name: 'Platform' }, as(lead));

  const project = await call(
    router.projects.create,
    { name: 'Launch', teamIds: [team.id] },
    as(lead),
  );

  const task = await call(
    router.tasks.create,
    { teamId: team.id, name: 'Ship v2', projectId: project.id },
    as(lead),
  );

  await withOrg(lead.orgId, async (tx) => {
    await updateTask(tx, lead, task.id, { propertiesData: { size: 'L' } });
    await updateProject(tx, lead, project.id, { propertiesData: { budget: 5 } });
  });

  return { lead, task, project };
};

describe('Data Extensions objects: the views core reads tasks and projects from', () => {
  it('has id, each field as the manifest types it and custom_fields jsonb, granted to core', async () => {
    const orgId = newOrg();
    const found: Record<string, Record<string, string | boolean | undefined>> = {};
    const wanted: Record<string, Record<string, string | boolean>> = {};

    for (const object of OBJECTS) {
      const columns = new Map(
        (await columnsOf(orgId, object.view)).map((column) => [column.name, column]),
      );

      found[object.view] = {
        granted: columns.get('id')?.granted,
        id: columns.get('id')?.category,
        custom_fields: columns.get('custom_fields')?.type,
        ...Object.fromEntries(object.fields.map(({ key }) => [key, columns.get(key)?.category])),
      };
      wanted[object.view] = {
        granted: true,
        id: 'S',
        custom_fields: 'jsonb',
        ...Object.fromEntries(object.fields.map((field) => [field.key, CATEGORY[field.type]])),
      };
    }

    expect(found).toEqual(wanted);
  });

  it('shows each record’s values by field id, in its own organisation only', async () => {
    const { lead, task, project } = await make();

    await make();

    expect(await rowsOf(lead.orgId, 'operation_task_fields')).toMatchObject([
      {
        id: task.id,
        name: 'Ship v2',
        team: 'Platform',
        project: 'Launch',
        custom_fields: { size: 'L' },
      },
    ]);
    expect(await rowsOf(lead.orgId, 'operation_project_fields')).toMatchObject([
      { id: project.id, name: 'Launch', custom_fields: { budget: 5 } },
    ]);
  });
});
