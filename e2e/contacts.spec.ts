import { expect, test } from './fixtures.ts';
import { panel, unique } from './helpers.ts';

test('a customer’s Tasks & requests tab shows a task given to them while it is open', async ({
  page,
  api,
  operation,
  team,
}) => {
  const customer = await api.customers.create({ firstName: 'Tuya', lastName: 'Gan' });

  await page.goto(`/contacts/customers/${customer.id}`);
  await page.getByRole('tab', { name: 'Tasks & requests' }).click();

  const tab = page.getByRole('tabpanel', { name: 'Tasks & requests' });

  await tab.getByRole('button', { name: 'New', exact: true }).click();
  await expect(page.getByRole('menuitem', { name: 'Task' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Request' })).toBeVisible();
  await page.keyboard.press('Escape');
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

  await tab.getByRole('button', { name: 'New project' }).click();
  await panel(page).getByRole('textbox', { name: 'Name' }).fill(name);
  await panel(page)
    .getByRole('button', { name: /^Teams/ })
    .click();
  await page.getByRole('option', { name: team.name }).click();
  await page.keyboard.press('Escape');
  await panel(page).getByRole('button', { name: 'Create project', exact: true }).click();

  // A record row is named by what it shows: its name, then its details.
  await expect(tab.getByRole('button', { name: new RegExp(`^${name} `) })).toBeVisible();
  await expect
    .poll(async () => (await operation.projects.list({ search: name })).items[0]?.companyId)
    .toBe(company.id);
});

test('a customer connects an existing task from its panel, then unlinks it after confirming', async ({
  page,
  api,
  operation,
  team,
}) => {
  const customer = await api.customers.create({ firstName: 'Bold', lastName: 'Bat' });
  const name = unique('Fix the invoice');
  const task = await operation.tasks.create({ teamId: team.id, name });
  const tab = page.getByRole('tabpanel', { name: 'Tasks & requests' });

  // The row reads "<team key>-<number> <name>" and its details; its Unlink button "Unlink <name>".
  const row = tab.getByRole('button', { name: new RegExp(`-${task.number} ${name} `) });

  await page.goto(`/contacts/customers/${customer.id}`);
  await page.getByRole('tab', { name: 'Tasks & requests' }).click();
  await tab.getByRole('button', { name: 'Connect task' }).click();

  const connect = panel(page);

  await connect.getByRole('textbox', { name: 'Search tasks' }).fill(name);
  await connect.getByRole('button', { name: new RegExp(`^Connect .*${name}$`) }).click();
  await expect(
    connect.getByRole('button', { name: new RegExp(`^Connect .*${name}$`) }),
  ).toBeHidden();
  // It stays in the panel, under Connected at the bottom.
  await expect(
    connect
      .getByRole('region', { name: 'Connected' })
      .getByRole('button', { name: new RegExp(`-${task.number} ${name}$`) }),
  ).toBeVisible();
  await expect
    .poll(async () => (await operation.tasks.get({ id: task.id })).customerId)
    .toBe(customer.id);

  await connect.getByRole('button', { name: 'Done' }).click();
  await expect(row).toBeVisible();

  await tab.getByRole('button', { name: `Unlink ${name}` }).click();

  const dialog = page.getByRole('alertdialog');

  await expect(dialog).toContainText(`Unlink ${name} from Bold Bat?`);
  await dialog.getByRole('button', { name: 'Unlink' }).click();

  await expect(row).toBeHidden();
  await expect.poll(async () => (await operation.tasks.get({ id: task.id })).customerId).toBeNull();
});

test('connecting a project of another company names it and asks before moving it', async ({
  page,
  api,
  operation,
  team,
}) => {
  const before = await api.companies.create({ primaryName: unique('Steppe LLC') });
  const after = await api.companies.create({ primaryName: unique('Altai LLC') });
  const name = unique('Warehouse');

  const project = await operation.projects.create({
    name,
    teamIds: [team.id],
    companyId: before.id,
  });

  await page.goto(`/contacts/companies/${after.id}`);
  await page.getByRole('tab', { name: 'Projects' }).click();
  await page
    .getByRole('tabpanel', { name: 'Projects' })
    .getByRole('button', { name: 'Connect project' })
    .click();

  const connect = panel(page);

  await connect.getByRole('textbox', { name: 'Search projects' }).fill(name);
  await expect(connect).toContainText(`Linked to ${before.primaryName}`);
  await connect.getByRole('button', { name: `Connect ${name}` }).click();

  const dialog = page.getByRole('alertdialog');

  await expect(dialog).toContainText(
    `${name} is linked to ${before.primaryName}. Move it to ${after.primaryName}?`,
  );
  await dialog.getByRole('button', { name: 'Move' }).click();

  const connected = connect.getByRole('region', { name: 'Connected' });

  await expect(connected.getByRole('button', { name, exact: true })).toBeVisible();
  await expect(connected).not.toContainText('Linked to');
  await expect
    .poll(async () => (await operation.projects.get({ id: project.id })).companyId)
    .toBe(after.id);
});

test('a company’s Tasks & requests tab lists its requests waiting in triage, to accept there', async ({
  page,
  api,
  operation,
  team,
}) => {
  const company = await api.companies.create({ primaryName: unique('Gobi LLC') });
  const name = unique('Login is slow');
  const request = await operation.tasks.request({ teamId: team.id, name, companyId: company.id });

  await page.goto(`/contacts/companies/${company.id}`);
  await page.getByRole('tab', { name: 'Tasks & requests' }).click();

  const tab = page.getByRole('tabpanel', { name: 'Tasks & requests' });
  const requests = tab.getByRole('region', { name: 'Requests' });
  const row = requests.getByRole('button', { name: new RegExp(`-${request.number} ${name} `) });

  // Waiting in triage, it is a request, not one of the company's tasks yet.
  await expect(row).toBeVisible();
  await expect(tab.getByRole('region', { name: 'Tasks' }).getByText(name)).toHaveCount(0);

  await row.click();
  await panel(page).getByRole('button', { name: 'Accept', exact: true }).click();
  await page.getByRole('button', { name: 'Accept', exact: true }).last().click();

  // Accepted, it keeps its number and moves up to the company's tasks.
  await expect(requests).toHaveCount(0);
  await expect(
    tab
      .getByRole('region', { name: 'Tasks' })
      .getByRole('button', { name: new RegExp(`-${request.number} ${name} `) }),
  ).toBeVisible();
});
