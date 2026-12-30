import { expect, test } from './fixtures.ts';
import { openRow, panel, row, teamPage, unique } from './helpers.ts';

test('New project creates a project of the team and opens it beside the list', async ({
  page,
  team,
}) => {
  const name = unique('Website relaunch');

  await page.goto(teamPage(team.id, 'projects'));
  await page.getByRole('button', { name: 'New project', exact: true }).first().click();
  await panel(page).getByRole('textbox', { name: 'Name' }).fill(name);
  await panel(page).getByRole('button', { name: 'Create project', exact: true }).click();

  await expect(panel(page).getByRole('button', { name, exact: true })).toBeVisible();
  await page.reload();
  await expect(row(page, name)).toHaveCount(1);
});

test('a project’s page opens on Overview, where a milestone is added', async ({
  page,
  operation,
  team,
}) => {
  const project = await operation.projects.create({
    name: unique('Mobile app'),
    teamIds: [team.id],
  });

  await page.goto(`/operation/projects/${project.id}`);
  await expect(page.getByRole('tab', { name: 'Overview' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.getByRole('tab', { name: 'Milestones' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Add milestone' }).first().click();
  await page.getByRole('textbox', { name: 'Milestone name' }).fill('Beta');
  await page.getByRole('button', { name: 'Add', exact: true }).click();

  await expect(page.getByRole('button', { name: 'Edit milestone Beta' })).toBeVisible();
  await expect
    .poll(async () => (await operation.milestones.list({ projectId: project.id })).items.length)
    .toBe(1);
});

test('in the panel a project’s description is its own tab', async ({ page, operation, team }) => {
  const name = unique('Website');

  const project = await operation.projects.create({
    name,
    teamIds: [team.id],
    description: '<p>Launch before summer.</p>',
  });

  await page.goto('/operation/projects');
  await openRow(page, name);
  await expect(panel(page).getByText('Status', { exact: true })).toBeVisible();
  await expect(panel(page).getByText('Launch before summer.')).toHaveCount(0);

  await panel(page).getByRole('tab', { name: 'Description' }).click();
  await expect(panel(page).getByText('Launch before summer.')).toBeVisible();

  // Its own page has it on Overview.
  await page.goto(`/operation/projects/${project.id}`);
  await expect(page.getByText('Launch before summer.')).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Description' })).toHaveCount(0);
});

test('the project list shows new progress when a task of the project is done', async ({
  page,
  operation,
  team,
}) => {
  const name = unique('Billing');
  const project = await operation.projects.create({ name, teamIds: [team.id] });

  const task = await operation.tasks.create({
    teamId: team.id,
    name: 'Invoice',
    projectId: project.id,
  });

  const done = (await operation.statuses.list({ teamId: team.id })).find(
    (status) => status.type === 4,
  );

  await page.goto('/operation/projects');
  await expect(row(page, name)).toContainText('0% completed');

  await operation.tasks.update({ id: task.id, statusId: done?.id });

  await expect(row(page, name)).toContainText('100% completed');
});

test('a task added from a project keeps the project when a template is picked', async ({
  page,
  operation,
  team,
}) => {
  const project = await operation.projects.create({
    name: unique('Onboarding'),
    teamIds: [team.id],
  });

  const other = await operation.projects.create({ name: unique('Other'), teamIds: [team.id] });

  await operation.templates.create({
    teamId: team.id,
    name: 'Bug report',
    defaults: { projectId: other.id, priority: 2 },
  });
  await page.goto(`/operation/projects/${project.id}`);
  await page.getByRole('tab', { name: 'Tasks' }).click();
  await page
    .getByRole('button', { name: /^Add task/ })
    .first()
    .click();
  await panel(page)
    .getByRole('button', { name: /^Template/ })
    .click();
  await page.getByRole('option', { name: 'Bug report' }).click();
  await panel(page).getByRole('textbox', { name: 'Name' }).fill('Login fails');
  await panel(page).getByRole('button', { name: 'Create task', exact: true }).click();

  await expect
    .poll(
      async () => (await operation.tasks.list({ teamId: team.id, search: 'Login fails' })).items[0],
    )
    .toMatchObject({ projectId: project.id, priority: 2 });
});
