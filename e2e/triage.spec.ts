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
