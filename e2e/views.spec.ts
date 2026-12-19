import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { display, panel, row, teamPage, unique } from './helpers.ts';

/** Picks a value in the list bar's View options menu: grouping, sub-grouping or ordering. */
const viewOption = async (page: Page, section: string, name: string) => {
  await page.getByRole('button', { name: 'View options', exact: true }).click();
  await page
    .getByRole('group', { name: section, exact: true })
    .getByRole('menuitemradio', { name, exact: true })
    .click();
  await page.keyboard.press('Escape');
};

/** A list group's or sub-group's header, by its name. */
const group = (page: Page, name: string) => page.getByRole('region', { name, exact: true }).first();

/** A board card, by its task's name. */
const card = (page: Page, name: string) =>
  page.locator('[aria-roledescription="movable card"]').filter({ hasText: name });

/** Picks a card up with Space, moves it with the keys, and drops it with Space. */
const moveCard = async (page: Page, name: string, keys: string[]) => {
  const status = page.getByRole('status').filter({ hasText: `${name} is` });

  await expect(card(page, name)).toBeVisible();
  await card(page, name).focus();
  await page.keyboard.press('Space');
  // Picked up: the board says where the card is, and again after each move.
  await expect(status).toBeVisible();

  for (const key of keys) {
    const before = await status.textContent();

    await page.keyboard.press(key);
    await expect(status).not.toHaveText(before ?? '');
  }

  await page.keyboard.press('Space');
};

/** Drags a card with the mouse into a column, as a member does. */
const dragCard = async (page: Page, name: string, column: string) => {
  const from = await card(page, name).boundingBox();
  const to = await page.getByRole('region', { name: column, exact: true }).boundingBox();

  if (!from || !to) throw new Error('the card or column is not on screen');

  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + 80, { steps: 12 });
  await page.mouse.up();
};

test('the list groups by priority, then sub-groups by assignee', async ({
  page,
  operation,
  team,
}) => {
  await operation.tasks.create({ teamId: team.id, name: 'Fix the outage', priority: 1 });
  await operation.tasks.create({ teamId: team.id, name: 'Tidy the docs', priority: 4 });
  await page.goto(teamPage(team.id, 'tasks'));

  await viewOption(page, 'Grouping', 'Priority');
  await expect(page).toHaveURL(/group=priority/);
  await expect(group(page, 'Urgent')).toContainText('Fix the outage');
  await expect(group(page, 'Low')).toContainText('Tidy the docs');
  await expect(group(page, 'High')).toHaveCount(0);

  await viewOption(page, 'Sub-grouping', 'Assignee');
  await expect(group(page, 'Urgent').getByRole('region', { name: 'No assignee' })).toContainText(
    'Fix the outage',
  );
});

test('a group’s + starts a task with the group’s value', async ({ page, operation, team }) => {
  await operation.tasks.create({ teamId: team.id, name: 'Something urgent', priority: 1 });
  await page.goto(`${teamPage(team.id, 'tasks')}?group=priority`);

  await group(page, 'Urgent').getByRole('button', { name: 'New task in Urgent' }).click();
  await panel(page).getByRole('textbox', { name: 'Name' }).fill('Another urgent one');
  await panel(page).getByRole('button', { name: 'Create task', exact: true }).click();

  await expect
    .poll(async () =>
      (await operation.tasks.list({ teamId: team.id })).items
        .filter((task) => task.priority === 1)
        .map((task) => task.name)
        .toSorted(),
    )
    .toEqual(['Another urgent one', 'Something urgent']);
});

test('a card moved to another priority column takes that priority', async ({
  page,
  operation,
  team,
}) => {
  await operation.tasks.create({ teamId: team.id, name: 'Rising', priority: 2 });
  await page.goto(`${teamPage(team.id, 'tasks')}?group=priority`);
  await display(page, 'Board');

  await dragCard(page, 'Rising', 'Urgent');

  await expect(
    page.getByRole('region', { name: 'Urgent', exact: true }).getByText('Rising'),
  ).toBeVisible();
  await expect
    .poll(async () => (await operation.tasks.list({ teamId: team.id })).items[0]?.priority)
    .toBe(1);
});

test('in manual order a card dragged within its column keeps its new place', async ({
  page,
  operation,
  team,
}) => {
  for (const name of ['Third', 'Second', 'First']) {
    await operation.tasks.create({ teamId: team.id, name });
  }

  await page.goto(`${teamPage(team.id, 'tasks')}?sort=manual`);
  await display(page, 'Board');

  const todo = page.getByRole('region', { name: 'Todo', exact: true });

  await expect(todo.locator('[aria-roledescription="movable card"]')).toHaveText([
    /First/,
    /Second/,
    /Third/,
  ]);

  await moveCard(page, 'Third', ['ArrowUp', 'ArrowUp']);

  await expect(todo.locator('[aria-roledescription="movable card"]')).toHaveText([
    /Third/,
    /First/,
    /Second/,
  ]);
  await expect
    .poll(async () =>
      (await operation.tasks.list({ teamId: team.id, sort: 'manual' })).items.map(
        (task) => task.name,
      ),
    )
    .toEqual(['Third', 'First', 'Second']);

  await page.reload();
  await expect(todo.locator('[aria-roledescription="movable card"]')).toHaveText([
    /Third/,
    /First/,
    /Second/,
  ]);
});

test('the selection gets a tag and a due date from the Actions menu', async ({
  page,
  operation,
  team,
}) => {
  const tag = await operation.tags.create({ name: unique('Customer') });

  await operation.tasks.create({ teamId: team.id, name: 'Call back' });
  await operation.tasks.create({ teamId: team.id, name: 'Send the quote' });
  await page.goto(teamPage(team.id, 'tasks'));

  await row(page, 'Call back').getByRole('checkbox').check();
  await row(page, 'Send the quote').getByRole('checkbox').check();

  await page.getByRole('button', { name: 'Actions', exact: true }).click();
  await page.getByRole('option', { name: 'Add tag…' }).click();
  await page.getByRole('option', { name: tag.name }).click();

  await page.getByRole('button', { name: 'Actions', exact: true }).click();
  await page.getByRole('option', { name: 'Set due date…' }).click();
  await page.getByRole('option', { name: 'Tomorrow' }).click();

  await expect
    .poll(async () =>
      (await operation.tasks.list({ teamId: team.id })).items.map(
        (task) => `${task.tagIds.join()}:${task.targetDate ? 'due' : 'none'}`,
      ),
    )
    .toEqual([`${tag.id}:due`, `${tag.id}:due`]);
});

test('the tasks list offers saved views, as core’s lists do', async ({ page, team }) => {
  await page.goto(teamPage(team.id, 'tasks'));

  await expect(
    page
      .getByRole('button', { name: 'All tasks' })
      .or(page.getByRole('link', { name: 'All tasks' })),
  ).toBeVisible();
});
