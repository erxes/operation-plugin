import { expect, test } from './fixtures.ts';
import { confirm, inMongolian, unique } from './helpers.ts';

test('a team made in Mongolian starts with Mongolian status names', async ({ page, operation }) => {
  const name = unique('Борлуулалт');

  await inMongolian(page);
  await page.goto('/operation/settings/teams/new');
  await page.getByRole('textbox', { name: 'Нэр' }).first().fill(name);
  await page.getByRole('button', { name: 'Баг үүсгэх' }).click();
  await expect(page).toHaveURL(/\/operation\/settings\/teams\/[\da-f-]{36}$/);

  const [team] = (await operation.teams.list({ mine: true })).filter((mine) => mine.name === name);
  const statuses = await operation.statuses.list({ teamId: team?.id ?? '' });

  expect(Object.fromEntries(statuses.map((status) => [status.type, status.name]))).toEqual({
    1: 'Хийгдэж буй',
    2: 'Хийх',
    3: 'Хойшлогдсон',
    4: 'Дууссан',
    5: 'Цуцлагдсан',
  });
});

test('a team’s statuses tell a screen reader how to move them, in the member’s language', async ({
  page,
  team,
}) => {
  await inMongolian(page);
  await page.goto(`/operation/settings/teams/${team.id}/statuses`);

  const handle = page.getByRole('button', { name: /-ийг зөөх$/ }).first();

  await expect(handle).toHaveAttribute('aria-roledescription', 'эрэмбэлэгдэх');
  await expect(handle).toHaveAccessibleDescription(
    'Зүйлийг авахын тулд Space, зөөхийн тулд сум товч, буулгахын тулд дахин Space, цуцлахын тулд Escape дарна уу.',
  );
});

test('a team’s settings save a new name, and Discard drops an unsaved one', async ({
  page,
  operation,
  team,
}) => {
  const renamed = `${team.name} renamed`;

  await page.goto(`/operation/settings/teams/${team.id}`);

  const name = page.getByRole('textbox', { name: 'Name', exact: true });

  await name.fill('Not kept');
  await page.getByRole('button', { name: 'Discard' }).click();
  await expect(name).toHaveValue(team.name);

  await name.fill(renamed);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(async () => (await operation.teams.get({ id: team.id })).name).toBe(renamed);
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
});

test('tags are added, renamed and deleted on the Tags page', async ({ page, operation }) => {
  const name = unique('Release');

  await page.goto('/operation/settings/tags');
  await page.getByRole('textbox', { name: 'New tag' }).fill(name);
  await page.getByRole('button', { name: 'Add tag' }).click();

  const item = page
    .getByRole('listitem')
    .filter({ has: page.getByRole('button', { name: `Delete ${name}` }) });

  await expect(item).toHaveCount(1);
  await item.getByRole('textbox', { name: 'Tag name' }).fill(`${name} 2`);
  await item.getByRole('textbox', { name: 'Tag name' }).blur();
  await expect
    .poll(async () => (await operation.tags.list({})).some((tag) => tag.name === `${name} 2`))
    .toBe(true);

  await page.getByRole('button', { name: `Delete ${name} 2` }).click();
  await confirm(page);
  await expect(page.getByRole('button', { name: `Delete ${name} 2` })).toHaveCount(0);
});

test('General settings show the time zone, and Discard drops an unsaved pick', async ({
  page,
  operation,
}) => {
  const { timezone } = await operation.settings.get();

  await page.goto('/operation/settings/general');

  const zone = page.getByRole('button', { name: 'Time zone' });

  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await zone.click();
  await page
    .getByRole('option', { name: /Ulaanbaatar/ })
    .first()
    .click();
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Discard' }).click();
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  expect((await operation.settings.get()).timezone).toBe(timezone);
});

test('a team of one says “1 member”, and the teams page logs no error', async ({ page, team }) => {
  await page.goto(`/operation/settings/teams/${team.id}/members`);
  await expect(page.getByRole('heading', { name: '1 member', exact: true })).toBeVisible();

  await page.goto('/operation/settings/teams');
  await expect(page.getByRole('button', { name: 'New team' })).toBeVisible();
});

const lookup = (url: URL) => url.pathname === '/core/v1/users' && url.searchParams.has('ids');

test('a team member whose name is still loading is never called a former member', async ({
  page,
  team,
}) => {
  await page.route(lookup, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
  const asked = page.waitForRequest((request) => lookup(new URL(request.url())));

  await page.goto(`/operation/settings/teams/${team.id}/members`);
  await asked;
  await expect(page.getByRole('heading', { name: '1 member', exact: true })).toBeVisible();
  expect(await page.getByText('Former member').count()).toBe(0);
  await expect(page.getByText('owner@e2e.test')).toBeVisible();
});
