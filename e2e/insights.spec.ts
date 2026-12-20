import { expect, test } from './fixtures.ts';

test('insights count the tasks made and completed, and who completed them', async ({
  page,
  operation,
  team,
}) => {
  const done = (await operation.statuses.list({ teamId: team.id })).find(
    (status) => status.type === 4,
  );

  if (!done) throw new Error('no completed status');

  await operation.tasks.create({ teamId: team.id, name: 'Draft the brief', statusId: done.id });
  await operation.tasks.create({ teamId: team.id, name: 'Review the brief' });

  await page.goto('/operation/insights');
  await page.getByRole('button', { name: 'Team: All teams' }).click();
  await page.getByRole('option', { name: team.name }).click();

  await expect(page.getByRole('region', { name: 'Created and completed' })).toBeVisible();

  const assignees = page.getByRole('table', { name: 'By assignee' });

  await expect(assignees.getByRole('row', { name: /Unassigned 1 1 0 d 1/ })).toBeVisible();
});
