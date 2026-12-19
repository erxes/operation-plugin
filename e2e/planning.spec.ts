import { expect, expectAccessible, test } from './fixtures.ts';
import { confirm, row, teamPage, unique } from './helpers.ts';

const STARTED = 1;

test('a paused project gets its own group in the projects list', async ({
  page,
  operation,
  team,
}) => {
  const name = unique('Billing');

  await operation.projects.create({ name, teamIds: [team.id], status: STARTED });
  await page.goto(teamPage(team.id, 'projects'));

  const inProgress = page.getByRole('region', { name: 'In progress', exact: true });

  await expect(inProgress.locator('li[data-record-row]').filter({ hasText: name })).toBeVisible();
  await row(page, name)
    .getByRole('button', { name: /^Status/ })
    .click();
  await page.getByRole('option', { name: 'Paused', exact: true }).click();

  const paused = page.getByRole('region', { name: 'Paused', exact: true });

  await expect(paused.locator('li[data-record-row]').filter({ hasText: name })).toBeVisible();
  await expect
    .poll(async () => (await operation.projects.list({ search: name })).items[0]?.status)
    .toBe(6);
});

test('an update sets the project’s health, and its author edits and deletes it', async ({
  page,
  operation,
  team,
}) => {
  const name = unique('Launch');
  const project = await operation.projects.create({ name, teamIds: [team.id], status: STARTED });

  await page.goto(`/operation/projects/${project.id}`);
  await page.getByRole('tab', { name: 'Updates' }).click();

  const form = page.getByRole('form', { name: 'New update' });

  await form.getByRole('textbox', { name: 'What happened' }).fill('The API is a week late.');
  await form.getByRole('button', { name: /^Health/ }).click();
  await page.getByRole('option', { name: 'At risk', exact: true }).click();
  await form.getByRole('button', { name: 'Post update' }).click();

  const posted = page.getByRole('listitem').filter({ hasText: 'The API is a week late.' });

  await expect(posted.getByText('At risk')).toBeVisible();
  await expect
    .poll(async () => (await operation.projects.get({ id: project.id })).health)
    .toBe('atRisk');
  await expectAccessible(page);

  await posted.getByRole('button', { name: 'Edit update' }).click();

  const edit = page.getByRole('form', { name: 'Edit update' });

  await edit.getByRole('button', { name: /^Health/ }).click();
  await page.getByRole('option', { name: 'Off track', exact: true }).click();
  await edit.getByRole('button', { name: 'Save' }).click();
  await expect
    .poll(async () => (await operation.projects.get({ id: project.id })).health)
    .toBe('offTrack');

  await posted.getByRole('button', { name: 'Delete update' }).click();
  await confirm(page);
  await expect(posted).toBeHidden();
  await expect
    .poll(async () => (await operation.projects.get({ id: project.id })).health)
    .toBeNull();
});

test('an initiative collects projects and rolls up their health', async ({
  page,
  operation,
  team,
}) => {
  const projectName = unique('Checkout');

  const project = await operation.projects.create({
    name: projectName,
    teamIds: [team.id],
    status: STARTED,
  });

  await operation.projects.postUpdate({
    projectId: project.id,
    health: 'offTrack',
    body: 'Blocked on payments',
  });

  const name = unique('Q1 growth');

  await page.goto('/operation/initiatives');
  await page.getByRole('button', { name: 'New initiative' }).first().click();
  await page.getByRole('textbox', { name: 'Initiative name' }).fill(name);
  await page.getByRole('button', { name: 'Create', exact: true }).click();

  await expect(page.getByRole('textbox', { name: 'Initiative name' })).toHaveValue(name);
  await page.getByRole('button', { name: /^Add project/ }).click();
  await page.getByRole('textbox').last().fill(projectName);
  await page.getByRole('option', { name: projectName }).click();

  const projects = page.getByRole('region', { name: 'Projects' });

  await expect(projects.getByText(projectName)).toBeVisible();
  await expect(page.getByText('Off track')).toBeVisible();

  await page.getByRole('button', { name: /^Status/ }).click();
  await page.getByRole('option', { name: 'Active', exact: true }).click();

  const [initiative] = await operation.initiatives.list({ search: name });

  expect(initiative).toMatchObject({ projectCount: 1, health: 'offTrack' });
  await expect
    .poll(async () => (await operation.initiatives.list({ search: name }))[0]?.status)
    .toBe('active');
  await expectAccessible(page);

  await page.goto('/operation/initiatives');

  const listed = page.getByRole('listitem').filter({ hasText: name });

  await expect(listed.getByText('Off track')).toBeVisible();
  await listed.getByRole('link', { name }).click();
  await page.getByRole('button', { name: 'Delete' }).click();
  await confirm(page);
  await expect(page).toHaveURL(/\/operation\/initiatives$/);
  expect(await operation.initiatives.list({ search: name })).toEqual([]);
  expect((await operation.projects.get({ id: project.id })).name).toBe(projectName);
});
