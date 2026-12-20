import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { panel, teamPage } from './helpers.ts';

/** A request in the triage list. */
const request = (page: Page, name: string) => page.getByRole('listitem').filter({ hasText: name });

test('New request sends a request to the team’s triage and opens it as a task', async ({
  page,
  team,
}) => {
  await page.goto(teamPage(team.id, 'triage'));
  await page.getByRole('button', { name: 'New request', exact: true }).first().click();
  await panel(page).getByRole('textbox', { name: 'Name' }).fill('Export to Excel');
  await panel(page).getByRole('button', { name: 'Submit request', exact: true }).click();

  await expect(
    panel(page).getByRole('button', { name: 'Export to Excel', exact: true }),
  ).toBeVisible();
  await expect(panel(page).getByText('Waiting in triage')).toBeVisible();
  await expect(request(page, 'Export to Excel')).toHaveCount(1);
});

test('j and k walk the requests, a accepts the open one with its number', async ({
  page,
  operation,
  team,
}) => {
  await operation.tasks.request({ teamId: team.id, name: 'Older request' });
  const newer = await operation.tasks.request({ teamId: team.id, name: 'Newer request' });
  await page.goto(teamPage(team.id, 'triage'));
  await expect(request(page, 'Older request')).toHaveCount(1);

  await page.keyboard.press('j');
  await expect(
    panel(page).getByRole('button', { name: 'Newer request', exact: true }),
  ).toBeVisible();
  await page.keyboard.press('j');
  await expect(
    panel(page).getByRole('button', { name: 'Older request', exact: true }),
  ).toBeVisible();
  await page.keyboard.press('k');
  await expect(
    panel(page).getByRole('button', { name: 'Newer request', exact: true }),
  ).toBeVisible();

  await page.keyboard.press('a');
  await page.getByRole('textbox', { name: 'Note' }).fill('Customers asked twice');
  await page.getByRole('button', { name: 'Accept', exact: true }).last().click();

  await expect(request(page, 'Newer request')).toHaveCount(0);
  await expect
    .poll(async () =>
      (await operation.tasks.list({ teamId: team.id })).items.map((task) => task.number),
    )
    .toEqual([newer.number]);
});

test('Decline needs a reason, and cancels the request with it', async ({
  page,
  operation,
  team,
}) => {
  const triage = await operation.tasks.request({ teamId: team.id, name: 'Dark mode' });

  await page.goto(teamPage(team.id, 'triage'));
  await request(page, 'Dark mode').getByRole('button').first().click();
  await panel(page).getByRole('button', { name: 'Decline', exact: true }).click();

  const save = page.getByRole('button', { name: 'Decline', exact: true }).last();

  await save.click();
  await expect(page.getByText('A reason is needed')).toBeVisible();
  await page.getByRole('textbox', { name: 'Reason' }).fill('Already planned');
  await save.click();

  await expect(request(page, 'Dark mode')).toHaveCount(0);
  // The last request decided, the panel closes; the task keeps the reason.
  await expect(panel(page)).toHaveCount(0);
  await page.goto(`/operation/tasks/${triage.id}`);
  await expect(page.getByText('Already planned', { exact: true })).toBeVisible();
  expect(await operation.tasks.get({ id: triage.id })).toMatchObject({
    statusType: 5,
    declineReason: 'Already planned',
  });
});

test('a project picked on the request goes with it when Accept takes it', async ({
  page,
  operation,
  team,
}) => {
  const project = await operation.projects.create({ name: 'Reports', teamIds: [team.id] });
  const triage = await operation.tasks.request({ teamId: team.id, name: 'Export to PDF' });

  await page.goto(teamPage(team.id, 'triage'));
  await request(page, 'Export to PDF').getByRole('button').first().click();
  await panel(page)
    .getByRole('button', { name: /^Project/ })
    .click();
  await page.getByRole('option', { name: 'Reports' }).click();
  await panel(page).getByRole('button', { name: 'Accept', exact: true }).click();

  await expect(request(page, 'Export to PDF')).toHaveCount(0);
  expect(await operation.tasks.get({ id: triage.id })).toMatchObject({
    projectId: project.id,
    statusType: 3,
  });
});

test('Accept into another status, from the arrow beside Accept', async ({
  page,
  operation,
  team,
}) => {
  const triage = await operation.tasks.request({ teamId: team.id, name: 'Fix the footer' });

  await page.goto(teamPage(team.id, 'triage'));
  await request(page, 'Fix the footer').getByRole('button').first().click();
  await panel(page).getByRole('button', { name: 'Accept into another status' }).click();
  await page.getByRole('menuitem', { name: 'Todo' }).click();

  await expect(request(page, 'Fix the footer')).toHaveCount(0);
  expect(await operation.tasks.get({ id: triage.id })).toMatchObject({ statusType: 2 });
});

test('a decided request makes way for the next one in the panel', async ({
  page,
  operation,
  team,
}) => {
  await operation.tasks.request({ teamId: team.id, name: 'Older ask' });
  await operation.tasks.request({ teamId: team.id, name: 'Newer ask' });

  await page.goto(teamPage(team.id, 'triage'));
  await request(page, 'Newer ask').getByRole('button').first().click();
  await expect(panel(page).getByRole('button', { name: 'Newer ask', exact: true })).toBeVisible();
  await panel(page).getByRole('button', { name: 'Accept', exact: true }).click();

  await expect(panel(page).getByRole('button', { name: 'Older ask', exact: true })).toBeVisible();
  await expect(request(page, 'Newer ask')).toHaveCount(0);
});

test('Mark as duplicate closes the request against a task', async ({ page, operation, team }) => {
  const task = await operation.tasks.create({ teamId: team.id, name: 'Login loop' });
  const triage = await operation.tasks.request({ teamId: team.id, name: 'Cannot sign in' });

  await page.goto(teamPage(team.id, 'triage'));
  await request(page, 'Cannot sign in').getByRole('button').first().click();
  await panel(page).getByRole('button', { name: 'Task actions' }).click();
  await page.getByRole('option', { name: 'Mark as duplicate' }).click();
  await page.getByRole('button', { name: /^Duplicate of/ }).click();
  // The picker's search takes the keys as it opens.
  await page.keyboard.type('Login loop');
  await page.getByRole('option', { name: 'Login loop' }).click();
  await page.getByRole('button', { name: 'Mark as duplicate', exact: true }).last().click();

  await expect(request(page, 'Cannot sign in')).toHaveCount(0);
  expect(await operation.tasks.get({ id: triage.id })).toMatchObject({ statusType: 5 });
  expect(await operation.tasks.relations({ id: triage.id })).toMatchObject([
    { type: 'duplicate', task: { id: task.id } },
  ]);
});

test('Snooze hides a request until it wakes, and Snoozed lists it', async ({
  page,
  operation,
  team,
}) => {
  await operation.tasks.request({ teamId: team.id, name: 'Renew the certificate' });

  await page.goto(teamPage(team.id, 'triage'));
  await request(page, 'Renew the certificate').getByRole('button').first().click();
  await panel(page).getByRole('button', { name: 'Task actions' }).click();
  await page.getByRole('option', { name: 'Snooze until tomorrow' }).click();

  await expect(request(page, 'Renew the certificate')).toHaveCount(0);
  await page.getByRole('switch', { name: 'Snoozed' }).click();
  await expect(request(page, 'Renew the certificate')).toContainText('Snoozed until');
  await request(page, 'Renew the certificate').getByRole('button').first().click();
  await panel(page).getByRole('button', { name: 'Task actions' }).click();
  await page.getByRole('option', { name: 'Wake it now' }).click();
  await expect(request(page, 'Renew the certificate')).toHaveCount(0);
  await page.getByRole('switch', { name: 'Snoozed' }).click();
  await expect(request(page, 'Renew the certificate')).toHaveCount(1);
});
