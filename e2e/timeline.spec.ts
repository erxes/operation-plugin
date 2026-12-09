import { expect, test } from './fixtures.ts';
import { display, panel, teamPage } from './helpers.ts';

/** Today's local midnight, `days` on: what the date pickers save. */
const day = (days: number) => {
  const date = new Date();

  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() + days);

  return date;
};

test('the timeline moves a task’s dates with the arrow keys and opens it on click', async ({
  page,
  operation,
  team,
}) => {
  await operation.tasks.create({
    teamId: team.id,
    name: 'Plan the launch',
    startDate: day(0),
    targetDate: day(2),
  });
  await page.goto(teamPage(team.id, 'tasks'));
  await display(page, 'Timeline');

  const bar = page.getByRole('button', { name: /Plan the launch,/ });

  await expect(bar).toBeVisible();
  await bar.focus();
  await page.keyboard.press('ArrowRight');

  await expect
    .poll(async () => {
      const [task] = (await operation.tasks.list({ teamId: team.id })).items;

      return [task?.startDate?.getTime(), task?.targetDate?.getTime()];
    })
    .toEqual([day(1).getTime(), day(3).getTime()]);

  // The due date alone, from the bar's end.
  await page.getByRole('button', { name: /^Due date of .*Plan the launch/ }).focus();
  await page.keyboard.press('Shift+ArrowRight');

  await expect
    .poll(async () =>
      (await operation.tasks.list({ teamId: team.id })).items[0]?.targetDate?.getTime(),
    )
    .toBe(day(10).getTime());

  await page.reload();
  await page.getByRole('button', { name: /Plan the launch,/ }).click();
  await expect(
    panel(page).getByRole('button', { name: 'Plan the launch', exact: true }),
  ).toBeVisible();
});

test('the timeline counts the tasks without dates', async ({ page, operation, team }) => {
  await operation.tasks.create({ teamId: team.id, name: 'Someday' });
  await page.goto(teamPage(team.id, 'tasks'));
  await display(page, 'Timeline');

  await expect(page.getByText('0 in view · 1 without dates')).toBeVisible();
});

test('an empty timeline goes to the nearest task', async ({ page, operation, team }) => {
  await operation.tasks.create({
    teamId: team.id,
    name: 'Next year’s audit',
    startDate: day(300),
    targetDate: day(302),
  });
  await page.goto(teamPage(team.id, 'tasks'));
  await display(page, 'Timeline');

  await expect(page.getByText('Nothing scheduled in these dates')).toBeVisible();
  await page.getByRole('button', { name: /^Go to / }).click();

  await expect(page.getByRole('button', { name: /Next year’s audit,/ })).toBeVisible();
  await expect(page.getByText('1 in view · 0 without dates')).toBeVisible();
});
