import { expect, test } from './fixtures.ts';
import { panel, row, teamPage } from './helpers.ts';

test('a task set to repeat weekly says so and stops on request', async ({
  page,
  operation,
  team,
}) => {
  await operation.tasks.create({ teamId: team.id, name: 'Send the weekly report' });
  await page.goto(teamPage(team.id, 'tasks'));
  await row(page, 'Send the weekly report')
    .getByRole('link', { name: 'Send the weekly report' })
    .click();

  await panel(page)
    .getByRole('button', { name: /^Show \d+ empty field/ })
    .first()
    .click();
  await panel(page).getByRole('button', { name: 'Set up' }).click();

  const form = panel(page).getByRole('form', { name: 'Repeat this task' });

  await form.getByRole('spinbutton', { name: 'Due after' }).fill('2');
  await form.getByRole('button', { name: 'Save' }).click();

  await expect(panel(page).getByText(/Every week on .+ · next /)).toBeVisible();

  await panel(page).getByRole('button', { name: 'Stop' }).click();
  await expect(panel(page).getByText('Does not repeat')).toBeVisible();
});
