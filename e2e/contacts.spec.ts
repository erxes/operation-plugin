import { expect, test } from './fixtures.ts';
import { panel, unique } from './helpers.ts';

test('a customer’s Tasks tab shows a task given to them while it is open', async ({
  page,
  api,
  operation,
  team,
}) => {
  const customer = await api.customers.create({ firstName: 'Tuya', lastName: 'Gan' });

  await page.goto(`/contacts/customers/${customer.id}`);
  await page.getByRole('tab', { name: 'Tasks' }).click();

  const tab = page.getByRole('tabpanel', { name: 'Tasks' });

  await expect(tab.getByRole('button', { name: 'Add task' })).toBeVisible();
  await operation.tasks.create({
    teamId: team.id,
    name: 'Send the quote',
    customerId: customer.id,
  });
  await expect(tab.getByText('Send the quote')).toBeVisible();
});

test('a company’s Projects tab adds a project for the company and opens it', async ({
  page,
  api,
  operation,
  team,
}) => {
  const company = await api.companies.create({ primaryName: unique('Nomad LLC') });
  const name = unique('Fit-out');

  await page.goto(`/contacts/companies/${company.id}`);
  await page.getByRole('tab', { name: 'Projects' }).click();

  const tab = page.getByRole('tabpanel', { name: 'Projects' });

  await tab.getByRole('button', { name: 'Add project' }).click();
  await panel(page).getByRole('textbox', { name: 'Name' }).fill(name);
  await panel(page)
    .getByRole('button', { name: /^Teams/ })
    .click();
  await page.getByRole('option', { name: team.name }).click();
  await page.keyboard.press('Escape');
  await panel(page).getByRole('button', { name: 'Create project', exact: true }).click();

  await expect(tab.getByRole('button', { name: new RegExp(name) })).toBeVisible();
  await expect
    .poll(async () => (await operation.projects.list({ search: name })).items[0]?.companyId)
    .toBe(company.id);
});
