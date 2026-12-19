import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { panel, teamPage } from './helpers.ts';

/** A request in the triage list. */
const request = (page: Page, name: string) => page.getByRole('listitem').filter({ hasText: name });

test('New request sends a request to the team’s triage', async ({ page, team }) => {
  await page.goto(teamPage(team.id, 'triage'));
  await page.getByRole('button', { name: 'New request', exact: true }).first().click();
  await panel(page).getByRole('textbox', { name: 'Name' }).fill('Export to Excel');
  await panel(page).getByRole('button', { name: 'Submit request', exact: true }).click();

  await expect(
    panel(page).getByRole('button', { name: 'Export to Excel', exact: true }),
  ).toBeVisible();
  await expect(request(page, 'Export to Excel')).toHaveCount(1);
});

test('j and k walk the requests, a accepts the open one as a task', async ({
  page,
  operation,
  team,
}) => {
  await operation.triages.create({ teamId: team.id, name: 'Older request' });
  await operation.triages.create({ teamId: team.id, name: 'Newer request' });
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
      (await operation.tasks.list({ teamId: team.id })).items.map((task) => task.name),
    )
    .toEqual(['Newer request']);
});

test('Decline needs a reason, and a declined request shows it under Show declined', async ({
  page,
  operation,
  team,
}) => {
  const triage = await operation.triages.create({ teamId: team.id, name: 'Dark mode' });

  await page.goto(teamPage(team.id, 'triage'));
  await request(page, 'Dark mode').getByRole('button').first().click();
  await panel(page).getByRole('button', { name: 'Decline', exact: true }).click();

  const save = page.getByRole('button', { name: 'Decline', exact: true }).last();

  await save.click();
  await expect(page.getByText('A reason is needed')).toBeVisible();
  await page.getByRole('textbox', { name: 'Reason' }).fill('Already planned');
  await save.click();

  await expect(request(page, 'Dark mode')).toHaveCount(0);
  await page.getByRole('switch', { name: 'Show declined' }).click();
  await request(page, 'Dark mode').getByRole('button').first().click();
  await expect(panel(page).getByText('Already planned')).toBeVisible();
  expect((await operation.triages.get({ id: triage.id })).declineReason).toBe('Already planned');
});

test('Accept puts the new task straight into a project', async ({ page, operation, team }) => {
  const project = await operation.projects.create({ name: 'Reports', teamIds: [team.id] });
  const triage = await operation.triages.create({ teamId: team.id, name: 'Export to PDF' });

  await page.goto(teamPage(team.id, 'triage'));
  await request(page, 'Export to PDF').getByRole('button').first().click();
  await panel(page).getByRole('button', { name: 'Accept', exact: true }).click();
  await page.getByRole('button', { name: /^Project/ }).click();
  await page.getByRole('option', { name: 'Reports' }).click();
  await page.getByRole('button', { name: 'Accept', exact: true }).last().click();

  await expect(request(page, 'Export to PDF')).toHaveCount(0);
  await expect
    .poll(async () => (await operation.tasks.get({ id: triage.id })).projectId)
    .toBe(project.id);
});

test('Mark as duplicate closes the request against a task', async ({ page, operation, team }) => {
  const task = await operation.tasks.create({ teamId: team.id, name: 'Login loop' });
  const triage = await operation.triages.create({ teamId: team.id, name: 'Cannot sign in' });

  await page.goto(teamPage(team.id, 'triage'));
  await request(page, 'Cannot sign in').getByRole('button').first().click();
  await panel(page).getByRole('button', { name: 'Request actions' }).click();
  await page.getByRole('option', { name: 'Mark as duplicate' }).click();
  await page.getByRole('button', { name: /^Duplicate of/ }).click();
  // The picker's search takes the keys as it opens.
  await page.keyboard.type('Login loop');
  await page.getByRole('option', { name: 'Login loop' }).click();
  await page.getByRole('button', { name: 'Mark as duplicate', exact: true }).last().click();

  await expect(request(page, 'Cannot sign in')).toHaveCount(0);
  expect(await operation.triages.get({ id: triage.id })).toMatchObject({
    duplicateOfId: task.id,
    declineReason: 'Duplicate of Login loop',
  });
});

test('Snooze hides a request until it wakes, and Snoozed lists it', async ({
  page,
  operation,
  team,
}) => {
  await operation.triages.create({ teamId: team.id, name: 'Renew the certificate' });

  await page.goto(teamPage(team.id, 'triage'));
  await request(page, 'Renew the certificate').getByRole('button').first().click();
  await panel(page).getByRole('button', { name: 'Request actions' }).click();
  await page.getByRole('option', { name: 'Snooze until tomorrow' }).click();

  await expect(request(page, 'Renew the certificate')).toHaveCount(0);
  await page.getByRole('switch', { name: 'Snoozed' }).click();
  await expect(request(page, 'Renew the certificate')).toContainText('Snoozed until');
  await request(page, 'Renew the certificate').getByRole('button').first().click();
  await panel(page).getByRole('button', { name: 'Request actions' }).click();
  await page.getByRole('option', { name: 'Wake it now' }).click();
  await expect(request(page, 'Renew the certificate')).toHaveCount(0);
  await page.getByRole('switch', { name: 'Snoozed' }).click();
  await expect(request(page, 'Renew the certificate')).toHaveCount(1);
});
