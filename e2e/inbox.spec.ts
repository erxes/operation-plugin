import type { Browser, Page } from '@playwright/test';
import { coreClient, expect, pluginClient, test } from './fixtures.ts';
import { panel, unique } from './helpers.ts';

const PASSWORD = `Tm-${unique('pass').replace(' ', '-')}-1`;

/** A teammate in the owner's team, signed in in their own browser. */
const teammate = async (browser: Browser, invite: (email: string) => Promise<{ id: string }>) => {
  const email = `${unique('teammate').replace(' ', '-')}@e2e.test`;
  const { id } = await invite(email);
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const page = await context.newPage();

  await page.goto('/');
  await page.getByRole('textbox', { name: 'Email' }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('button', { name: 'Sign in' })).toHaveCount(0);

  return { id, page };
};

const inboxRow = (page: Page, name: string) => page.getByRole('listitem').filter({ hasText: name });

/** The sidebar's Inbox item, with its unread count. */
const inboxItem = (page: Page) =>
  page.locator('[data-sidebar="menu-item"]').filter({ hasText: 'Inbox' }).first();

test('an assignment and a mention land in the inbox, one row per task', async ({
  page,
  browser,
  baseURL,
  pluginURL,
  api,
  operation,
  team,
}) => {
  const { userId: ownerId } = await operation.settings.me();
  const billingName = unique('Fix the billing export');
  const loginName = unique('Login page times out');

  const mate = await teammate(browser, (email) =>
    api.users.invite({ email, password: PASSWORD, fullName: 'Bat Teammate', role: 'admin' }),
  );

  await operation.teams.addMembers({ id: team.id, memberIds: [mate.id] });

  const theirs = await pluginClient(mate.page.request, baseURL, pluginURL);

  await theirs.tasks.create({ teamId: team.id, name: billingName, assigneeId: ownerId });
  const login = await theirs.tasks.create({ teamId: team.id, name: loginName });

  await coreClient(mate.page.request, baseURL).activities.addNote({
    targetType: 'operation.task',
    targetId: login.id,
    body: 'Can you look at this before Friday?',
    mentions: [ownerId],
  });
  await mate.page.context().close();

  await page.goto('/operation/inbox');
  // Core delivers the notifications from the plugin's events a moment later.
  await expect(async () => {
    await page.reload();
    await expect(inboxRow(page, loginName)).toBeVisible({ timeout: 2000 });
    await expect(inboxRow(page, billingName)).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 30_000 });

  await expect(inboxRow(page, billingName)).toContainText('Assigned to you');
  await expect(inboxRow(page, loginName)).toContainText(
    'Mentioned you: Can you look at this before Friday?',
  );
  await expect(inboxRow(page, loginName).getByLabel('Unread', { exact: true })).toBeVisible();
  await expect(inboxItem(page)).toContainText(/\d/);

  // Opening a row shows the task in core's panel and reads its notifications.
  await inboxRow(page, loginName).getByRole('button').first().click();
  await expect(panel(page).getByRole('button', { name: loginName, exact: true })).toBeVisible();
  await expect(inboxRow(page, loginName).getByLabel('Unread', { exact: true })).toHaveCount(0);

  const billing = inboxRow(page, billingName);

  await billing.hover();
  await billing.getByRole('button', { name: 'Delete notification' }).click();
  await expect(billing).toHaveCount(0);
  await page.reload();
  await expect(inboxRow(page, loginName)).toBeVisible();
  await expect(inboxRow(page, billingName)).toHaveCount(0);
});
