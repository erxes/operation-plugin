import { expect, test } from './fixtures.ts';
import { display, panel, row, teamPage } from './helpers.ts';

test('Add task creates a task and opens it beside the list', async ({ page, team }) => {
  await page.goto(teamPage(team.id, 'tasks'));
  await page
    .getByRole('button', { name: /^Add task/ })
    .first()
    .click();

  await panel(page).getByRole('textbox', { name: 'Name' }).fill('Write the release notes');
  await panel(page).getByRole('button', { name: 'Create task', exact: true }).click();

  // The draft becomes the task in the same panel.
  await expect(panel(page).getByText('New task', { exact: true })).toBeHidden();
  await expect(
    panel(page).getByRole('button', { name: 'Write the release notes', exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(row(page, 'Write the release notes')).toHaveCount(1);
});

test('a priority picked in a row is saved, after a contact’s Tasks tab was open', async ({
  page,
  api,
  operation,
  team,
}) => {
  const customer = await api.customers.create({ firstName: 'Saraa', lastName: 'Bold' });

  await operation.tasks.create({ teamId: team.id, name: 'Call Saraa', customerId: customer.id });
  await page.goto(`/contacts/customers/${customer.id}`);
  await page.getByRole('tab', { name: 'Tasks' }).click();
  await expect(page.getByRole('link', { name: /Call Saraa/ })).toBeVisible();

  // Within the same page, so the contact's tab query stays cached while the row changes the task.
  await page.getByRole('button', { name: 'Open app' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Operation' }).click();
  await page.getByRole('button', { name: team.name, exact: true }).click();
  await page
    .locator(`a[href="${teamPage(team.id, 'tasks')}"]`)
    .first()
    .click();
  await row(page, 'Call Saraa').hover();
  await row(page, 'Call Saraa')
    .getByRole('button', { name: /^Priority/ })
    .click();
  await page.getByRole('option', { name: 'Urgent' }).first().click();

  await expect
    .poll(async () => (await operation.tasks.list({ teamId: team.id })).items[0]?.priority)
    .toBe(1);
});

test('a task due today is not late yet', async ({ page, operation, team }) => {
  const today = new Date();

  today.setHours(0, 0, 0, 0);
  await operation.tasks.create({ teamId: team.id, name: 'Due today', targetDate: today });
  await page.goto(teamPage(team.id, 'tasks'));

  const due = row(page, 'Due today').getByRole('button', { name: /^Due date/ });

  await expect(due).toBeVisible();
  await expect(due.locator('.text-destructive')).toHaveCount(0);
});

test('a board column counts every task in its status, not just those loaded', async ({
  page,
  operation,
  team,
}) => {
  await operation.tasks.import({
    teamId: team.id,
    rows: Array.from({ length: 55 }, (_, index) => ({ line: index + 1, name: `Load ${index}` })),
  });
  await page.goto(teamPage(team.id, 'tasks'));
  await display(page, 'Board');

  const todo = page.getByRole('region', { name: 'Todo', exact: true });

  await expect(todo.locator('header')).toContainText('55');
});

test('each status shows its tasks from the start and loads more as it scrolls', async ({
  page,
  operation,
  team,
}) => {
  const statuses = await operation.statuses.list({ teamId: team.id });
  const backlog = statuses.find((status) => status.type === 3);

  await operation.tasks.import({
    teamId: team.id,
    rows: Array.from({ length: 55 }, (_, index) => ({ line: index + 1, name: `Load ${index}` })),
  });
  await operation.tasks.create({ teamId: team.id, name: 'Someday', statusId: backlog?.id });
  await page.goto(teamPage(team.id, 'tasks'));

  // 55 tasks in another status don't hide the backlog's.
  await expect(row(page, 'Someday')).toBeVisible();

  const todo = page.getByRole('region', { name: 'Todo', exact: true });

  await expect(todo.locator('[data-record-row]')).toHaveCount(50);
  await todo.locator('[data-record-row]').last().scrollIntoViewIfNeeded();
  await expect(todo.locator('[data-record-row]')).toHaveCount(55);

  await display(page, 'Board');
  await expect(
    page
      .getByRole('region', { name: backlog?.name ?? 'Backlog', exact: true })
      .getByText('Someday'),
  ).toBeVisible();
});

test('a board card tells a screen reader how to move it, as erxes says it everywhere', async ({
  page,
  operation,
  team,
}) => {
  await operation.tasks.create({ teamId: team.id, name: 'Move me' });
  await page.goto(teamPage(team.id, 'tasks'));
  await display(page, 'Board');

  const card = page.locator('[aria-roledescription="movable card"]').filter({ hasText: 'Move me' });

  await expect(card).toHaveAttribute('aria-roledescription', 'movable card');
  await expect(card).toHaveAccessibleDescription(
    'Press Enter to open the card. Press Space to pick it up, the arrow keys to move it, Space again to drop it, or Escape to cancel.',
  );
});

test('the table shows the team’s tasks, and a status picked in it is saved', async ({
  page,
  operation,
  team,
}) => {
  await operation.tasks.create({ teamId: team.id, name: 'Table task' });
  await page.goto(teamPage(team.id, 'tasks'));
  await display(page, 'Table');

  const cells = page.getByRole('row').filter({ hasText: 'Table task' });

  await cells.getByRole('button', { name: /^Status/ }).click();
  await page.getByRole('option', { name: 'In progress' }).click();

  await expect
    .poll(async () => (await operation.tasks.list({ teamId: team.id })).items[0]?.statusType)
    .toBe(1);
});

test('the table lists the newest task first until another order is picked', async ({
  page,
  operation,
  team,
}) => {
  const started = (await operation.statuses.list({ teamId: team.id })).find(
    (status) => status.type === 1,
  );

  // By status, the started task comes first; by date, the one made last does.
  await operation.tasks.create({ teamId: team.id, name: 'Made first', statusId: started?.id });
  await operation.tasks.create({ teamId: team.id, name: 'Made last' });
  await page.goto(teamPage(team.id, 'tasks'));
  await display(page, 'Table');

  const order = () =>
    page
      .getByRole('row')
      .filter({ hasText: /Made (first|last)/ })
      .allTextContents()
      .then((rows) => rows.map((text) => (text.includes('Made first') ? 'first' : 'last')));

  await expect.poll(order).toEqual(['last', 'first']);

  await page.getByRole('button', { name: 'View options', exact: true }).click();
  await page.getByRole('menuitemradio', { name: 'Status' }).click();

  await expect.poll(order).toEqual(['first', 'last']);
});

test('a task’s panel saves a change and the list row shows it', async ({
  page,
  operation,
  team,
}) => {
  await operation.tasks.create({ teamId: team.id, name: 'Panel task' });
  await page.goto(teamPage(team.id, 'tasks'));
  await row(page, 'Panel task').getByRole('link', { name: 'Panel task' }).click();

  await panel(page)
    .getByRole('button', { name: /^Priority/ })
    .click();
  await page.getByRole('option', { name: 'High' }).click();

  await expect(row(page, 'Panel task').getByRole('button', { name: /^Priority/ })).toContainText(
    'High',
  );
  await panel(page).getByRole('button', { name: 'Close', exact: true }).click();
  await expect(panel(page)).toBeHidden();
});
