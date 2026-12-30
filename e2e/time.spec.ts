import { expect, test } from './fixtures.ts';
import { openMoreTab, panel, row, teamPage, unique } from './helpers.ts';

const openTask = async (page: Parameters<typeof row>[0], name: string) => {
  await row(page, name).getByRole('link', { name }).click();
  await expect(panel(page).getByRole('button', { name, exact: true })).toBeVisible();
};

test('time logged by hand shows on the task with its total', async ({ page, operation, team }) => {
  await operation.tasks.create({ teamId: team.id, name: 'Price the plans' });
  await page.goto(teamPage(team.id, 'tasks'));
  await openTask(page, 'Price the plans');

  await panel(page).getByRole('button', { name: 'Log time' }).click();

  const form = panel(page).getByRole('form', { name: 'Log time' });

  await form.getByRole('textbox', { name: 'Time spent' }).fill('1h 30m');
  await form.getByRole('textbox', { name: 'Note' }).fill('Competitor research');
  await form.getByRole('button', { name: 'Log' }).click();

  const logged = panel(page).getByRole('list', { name: 'Logged time' });

  await expect(logged.getByText('1h 30m')).toBeVisible();
  await expect(logged.getByText('Competitor research')).toBeVisible();

  await openMoreTab(page, 'Time');
  await expect(panel(page).getByRole('tab', { name: 'Time' })).toBeVisible();
  await expect(logged.getByText('1h 30m')).toBeVisible();
});

test('a length that does not read as one is refused in the form', async ({
  page,
  operation,
  team,
}) => {
  await operation.tasks.create({ teamId: team.id, name: 'Write the FAQ' });
  await page.goto(teamPage(team.id, 'tasks'));
  await openTask(page, 'Write the FAQ');

  await panel(page).getByRole('button', { name: 'Log time' }).click();

  const form = panel(page).getByRole('form', { name: 'Log time' });

  await form.getByRole('textbox', { name: 'Time spent' }).fill('soon');
  await form.getByRole('button', { name: 'Log' }).click();
  await expect(form.getByText('Type a length such as 1h 30m, 45m or 1.5h')).toBeVisible();
});

test('a running timer shows in the corner of every page and stops from there', async ({
  page,
  operation,
  team,
}) => {
  await operation.tasks.create({ teamId: team.id, name: 'Fix the checkout' });
  await page.goto(teamPage(team.id, 'tasks'));
  await openTask(page, 'Fix the checkout');

  try {
    await panel(page).getByRole('button', { name: 'Start timer' }).click();

    const timer = page.getByRole('region', { name: 'Running timer' });

    await expect(timer).toContainText('Fix the checkout');

    await page.goto('/contacts/customers');
    await expect(timer).toContainText('Fix the checkout');

    await timer.getByRole('button', { name: 'Stop timer' }).click();
    await expect(timer).toHaveCount(0);
  } finally {
    await operation.time.stop();
  }
});

test('the timesheet adds up the week by task and day', async ({ page, operation, team }) => {
  // The owner's timesheet holds every run's time, so the name tells this one apart.
  const name = unique('Plan the launch');
  const task = await operation.tasks.create({ teamId: team.id, name });

  await operation.time.log({ taskId: task.id, startedAt: new Date(), seconds: 2 * 3600 });
  await operation.time.log({ taskId: task.id, startedAt: new Date(), seconds: 1800 });
  await page.goto('/operation/timesheet');

  const sheet = page.getByRole('table', { name: 'Timesheet' });
  const line = sheet.getByRole('row').filter({ hasText: name });

  await expect(line).toContainText('2h 30m');
});

test("a project's Overview sums the time logged on its tasks", async ({
  page,
  operation,
  team,
}) => {
  const project = await operation.projects.create({ name: 'Rebrand', teamIds: [team.id] });

  const task = await operation.tasks.create({
    teamId: team.id,
    name: 'New logo',
    projectId: project.id,
  });

  await operation.time.log({ taskId: task.id, startedAt: new Date(), seconds: 3 * 3600 });
  await page.goto(`/operation/projects/${project.id}`);

  const logged = page.getByRole('region', { name: 'Time logged' });

  await expect(logged).toContainText('3h');
  await expect(logged.getByRole('list', { name: 'Time by member' })).toContainText('Olivia');
});

test('an estimate shows what is left, then how far over the logged time is', async ({
  page,
  operation,
  team,
}) => {
  const task = await operation.tasks.create({ teamId: team.id, name: 'Migrate the data' });

  await operation.time.log({ taskId: task.id, startedAt: new Date(), seconds: 5400 });
  await page.goto(teamPage(team.id, 'tasks'));
  await openTask(page, 'Migrate the data');

  const estimate = async (length: string) => {
    const form = panel(page).getByRole('form', { name: 'Time estimate' });

    await form.getByRole('textbox', { name: 'Estimated' }).fill(length);
    await form.getByRole('button', { name: 'Save' }).click();
  };

  await panel(page).getByRole('button', { name: 'Set a time estimate' }).click();
  await estimate('4h');
  await expect(panel(page).getByText('4h estimated')).toBeVisible();
  await expect(panel(page).getByText('2h 30m left')).toBeVisible();

  await panel(page).getByRole('button', { name: 'Edit the time estimate' }).click();
  await estimate('1h');
  await expect(panel(page).getByText('30m over')).toBeVisible();

  // Blank clears it.
  await panel(page).getByRole('button', { name: 'Edit the time estimate' }).click();
  await estimate('');
  await expect(panel(page).getByRole('button', { name: 'Set a time estimate' })).toBeVisible();
});
