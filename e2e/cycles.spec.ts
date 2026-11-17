import type { Client } from '@operation/api';
import { expect, test } from './fixtures.ts';
import { confirm, figure, inMongolian, panel, teamPage } from './helpers.ts';

const DAY = 86_400_000;

// The browser an hour ahead of the organisation's UTC, so a picked day is not the API's day.
test.use({ timezoneId: 'Africa/Lagos' });

/** A running cycle: the owner's 2 points, 1 of them done, and 3 unassigned points. */
const runningCycle = async (operation: Client, teamId: string) => {
  const [owner] = await operation.teams.members({ teamIds: [teamId] });
  const ownerId = owner?.memberId;
  const now = Date.now();

  const cycle = await operation.cycles.create({
    teamId,
    startDate: new Date(now),
    endDate: new Date(now + 13 * DAY),
  });

  const done = (await operation.statuses.list({ teamId })).find((status) => status.type === 4);

  await operation.tasks.create({
    teamId,
    name: 'Mine done',
    cycleId: cycle.id,
    assigneeId: ownerId,
    statusId: done?.id,
  });
  await operation.tasks.create({
    teamId,
    name: 'Mine open',
    cycleId: cycle.id,
    assigneeId: ownerId,
  });
  await operation.tasks.create({ teamId, name: 'Nobody’s', cycleId: cycle.id, estimatePoint: 3 });

  return cycle;
};

test('New cycle without a name numbers it, in the member’s language', async ({ page, team }) => {
  await inMongolian(page);
  await page.goto(teamPage(team.id, 'cycles'));
  await page.getByRole('button', { name: 'Шинэ мөчлөг' }).first().click();
  await panel(page).getByRole('button', { name: 'Мөчлөг үүсгэх' }).click();

  await expect(panel(page).getByRole('button', { name: 'Мөчлөг 1', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Мөчлөг 1/ })).toBeVisible();
});

test('the report narrows to the unassigned work', async ({ page, operation, team }) => {
  const cycle = await runningCycle(operation, team.id);
  const names = Promise.withResolvers<void>();

  // Core answers with the members' names only when the test lets it.
  await page.route(
    (url) => url.pathname.endsWith('/core/v1/users') && url.searchParams.has('ids'),
    async (route) => {
      await names.promise;
      await route.continue();
    },
  );
  await page.goto(`/operation/cycles/${cycle.id}`);
  await page.getByRole('tab', { name: 'Report' }).click();
  await expect(figure(page, 'Scope')).toContainText('5');

  // Until then the owner's row waits for the name; it isn't "Unassigned".
  await expect(page.getByRole('button', { name: /^…/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Unassigned/ })).toHaveCount(1);
  names.resolve();
  await expect(page.getByRole('button', { name: /^Olivia Owner/ })).toBeVisible();

  await page.getByRole('button', { name: /^Unassigned/ }).click();

  await expect(page.getByText('Showing Unassigned’s work')).toBeVisible();
  await expect(figure(page, 'Scope')).toHaveText('3');
});

test('an ended cycle keeps its totals, for everyone and per person', async ({
  page,
  operation,
  team,
}) => {
  const cycle = await runningCycle(operation, team.id);

  await page.goto(`/operation/cycles/${cycle.id}`);
  await page.getByRole('button', { name: 'Cycle actions' }).click();
  await page.getByRole('option', { name: 'End cycle' }).click();
  await confirm(page);
  await expect(page.getByText('Ended', { exact: true }).first()).toBeVisible();

  await page.getByRole('tab', { name: 'Report' }).click();
  await expect(figure(page, 'Scope')).toHaveText('5');
  await page.getByRole('button', { name: /Olivia Owner/ }).click();

  await expect(figure(page, 'Scope')).toHaveText('2');
  await expect(figure(page, 'Completed')).toContainText('1');
  await expect(
    page.getByText('An ended cycle keeps each person’s totals, not their chart.'),
  ).toBeVisible();

  await page.goto(teamPage(team.id, 'cycles'));
  await expect(page.getByRole('link', { name: /^Cycle 1 .* 20% of 5 points/ })).toBeVisible();
});
