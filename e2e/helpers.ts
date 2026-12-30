import { expect, type Page } from '@playwright/test';

/** A row of a task or project list. */
export const row = (page: Page, name: string) =>
  page.locator('li[data-record-row]').filter({ hasText: name });

/** Core's side panel, where a record opens and a new one is drafted, in English or Mongolian. */
export const panel = (page: Page) =>
  page.getByRole('complementary').filter({
    has: page.getByRole('separator', {
      name: /^(Resize side panel|Хажуу самбарын өргөнийг өөрчлөх)$/,
    }),
  });

/** Opens a task or project from its row: it opens beside the list. */
export const openRow = async (page: Page, name: string) => {
  await row(page, name).getByRole('link', { name }).click();
  await expect(panel(page).getByRole('button', { name, exact: true })).toBeVisible();
};

/** Opens a tab the panel's width leaves behind its "+N More" menu. */
export const openMoreTab = async (page: Page, name: string) => {
  await panel(page)
    .getByRole('button', { name: /^\+\d+ More$/ })
    .click();
  await page.getByRole('menuitem', { name, exact: true }).click();
};

/** A team's page: tasks, projects, cycles or triage. */
export const teamPage = (teamId: string, name: 'tasks' | 'projects' | 'cycles' | 'triage') =>
  `/operation/team/${teamId}/${name}`;

/** Switches a list's display (List, Board, Table, Timeline) from its Display menu. */
export const display = async (page: Page, name: 'List' | 'Board' | 'Table' | 'Timeline') => {
  await page.getByRole('button', { name: 'Display', exact: true }).first().click();
  await page.getByRole('button', { name, exact: true }).click();
  await page.keyboard.press('Escape');
};

/** One figure of a progress summary (Scope, Started, Completed), as the page shows it. */
export const figure = (page: Page, label: 'Scope' | 'Started' | 'Completed') =>
  page
    .locator('dl > div')
    .filter({ has: page.getByRole('term').getByText(label, { exact: true }) })
    .getByRole('definition');

/** Answers core's confirm dialog. */
export const confirm = async (page: Page) => {
  const dialog = page.getByRole('alertdialog');

  await dialog.getByRole('button').last().click();
  await expect(dialog).toBeHidden();
};

/** Shows the UI in Mongolian from the first page load; a blank page has no storage to set. */
export const inMongolian = (page: Page) =>
  page.addInitScript(() => {
    if (location.protocol.startsWith('http')) {
      localStorage.setItem('erxes:ui:language', JSON.stringify('mn'));
    }
  });

/** A unique name, so specs running in parallel find their own records. */
export const unique = (name: string) => `${name} ${Math.random().toString(36).slice(2, 7)}`;
