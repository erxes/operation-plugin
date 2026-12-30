import { expect, test } from './fixtures.ts';
import { openMoreTab, openRow, panel, row, teamPage } from './helpers.ts';

test('a sub-task shows under its parent, and the parent counts it', async ({
  page,
  operation,
  team,
}) => {
  const parent = await operation.tasks.create({ teamId: team.id, name: 'Launch the site' });

  await operation.tasks.create({ teamId: team.id, name: 'Write the copy', parentId: parent.id });
  await page.goto(teamPage(team.id, 'tasks'));

  await expect(row(page, 'Launch the site')).toContainText('0/1');

  await openRow(page, 'Launch the site');
  await openMoreTab(page, 'Sub-tasks');
  await expect(panel(page).getByText('Write the copy')).toBeVisible();
});

test('a task’s page opens on Overview: its description, then its sub-tasks', async ({
  page,
  operation,
  team,
}) => {
  const parent = await operation.tasks.create({
    teamId: team.id,
    name: 'Ship the app',
    description: '<p>Stores first, then the website.</p>',
  });

  await operation.tasks.create({ teamId: team.id, name: 'App Store listing', parentId: parent.id });
  await page.goto(`/operation/tasks/${parent.id}`);

  await expect(page.getByRole('tab', { name: 'Overview' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.getByText('Stores first, then the website.')).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Sub-tasks' }).getByText('App Store listing'),
  ).toBeVisible();
  // Sub-tasks and the description have their own tabs in the panel only.
  await expect(page.getByRole('tab', { name: 'Sub-tasks' })).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Description' })).toHaveCount(0);
});

test('in the panel a task’s description is its own tab', async ({ page, operation, team }) => {
  await operation.tasks.create({
    teamId: team.id,
    name: 'Ship the app',
    description: '<p>Stores first, then the website.</p>',
  });

  await page.goto(teamPage(team.id, 'tasks'));
  await openRow(page, 'Ship the app');
  await expect(panel(page).getByText('Status', { exact: true })).toBeVisible();
  await expect(panel(page).getByText('Stores first, then the website.')).toHaveCount(0);

  await panel(page).getByRole('tab', { name: 'Description' }).click();
  await expect(panel(page).getByText('Stores first, then the website.')).toBeVisible();
});

test('a task picked as its blocker marks it Blocked in the list', async ({
  page,
  operation,
  team,
}) => {
  await operation.tasks.create({ teamId: team.id, name: 'Build the API' });
  await operation.tasks.create({ teamId: team.id, name: 'Build the screens' });
  await page.goto(teamPage(team.id, 'tasks'));
  await openRow(page, 'Build the screens');

  await panel(page)
    .getByRole('button', { name: /^Relation/ })
    .click();
  await page.getByRole('option', { name: 'Blocked by' }).click();
  await panel(page)
    .getByRole('button', { name: /^Add relation/ })
    .click();
  await page.getByRole('option', { name: /Build the API/ }).click();

  await expect(panel(page).getByRole('list', { name: 'Relations' })).toContainText('Build the API');
  await expect(row(page, 'Build the screens')).toContainText('Blocked');
});

test('an archived task leaves the list; Archived shows it and Restore brings it back', async ({
  page,
  operation,
  team,
}) => {
  await operation.tasks.create({ teamId: team.id, name: 'Old idea' });
  await page.goto(teamPage(team.id, 'tasks'));
  await openRow(page, 'Old idea');

  await page.getByRole('button', { name: 'Task actions' }).click();
  await page.getByRole('option', { name: 'Archive task' }).click();
  await expect(row(page, 'Old idea')).toHaveCount(0);

  await page.getByRole('button', { name: 'Archived', exact: true }).click();
  await expect(row(page, 'Old idea')).toHaveCount(1);
  await expect(panel(page).getByText(/^Archived on/)).toBeVisible();
  await panel(page).getByRole('button', { name: 'Restore', exact: true }).click();
  await expect(row(page, 'Old idea')).toHaveCount(0);

  await page.getByRole('button', { name: 'Archived', exact: true }).click();
  await expect(row(page, 'Old idea')).toHaveCount(1);
});

test('the creator follows a task and can stop', async ({ page, operation, team }) => {
  await operation.tasks.create({ teamId: team.id, name: 'Renew the domain' });
  await page.goto(teamPage(team.id, 'tasks'));
  await openRow(page, 'Renew the domain');

  await page.getByRole('button', { name: 'Task actions' }).click();
  await page.getByRole('option', { name: 'Unsubscribe' }).click();
  await page.getByRole('button', { name: 'Task actions' }).click();
  await expect(page.getByRole('option', { name: 'Subscribe', exact: true })).toBeVisible();
});

test('a team sets how long closed tasks wait before they are archived', async ({
  page,
  operation,
  team,
}) => {
  await page.goto(`/operation/settings/teams/${team.id}`);
  await page.getByRole('combobox', { name: 'Auto-archive' }).click();
  await page.getByRole('option', { name: 'After 3 months' }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();

  await expect
    .poll(async () => (await operation.teams.get({ id: team.id })).autoArchiveMonths)
    .toBe(3);
});
