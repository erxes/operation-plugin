import type { Page } from '@playwright/test';
import { expect, expectAccessible, test } from './fixtures.ts';
import { TEAM } from './owner.ts';

/** The links a sidebar lists for the owner, who may open every one, with their labels. */
const sidebarLinks = async (page: Page, item: RegExp) => {
  const links = page.locator('a[href^="/operation/"]');

  await links.first().waitFor({ state: 'visible' });

  const all = await links.evaluateAll((anchors) =>
    anchors.map((anchor) => ({
      href: anchor.getAttribute('href') ?? '',
      label: anchor.textContent?.trim() ?? '',
    })),
  );

  return all.filter(
    (link, index) =>
      item.test(link.href) && all.findIndex((other) => other.href === link.href) === index,
  );
};

/** Opens the owner's team in the sidebar, which starts folded on pages outside it. */
const openTeam = async (page: Page) => {
  const team = page.getByRole('button', { name: TEAM.name, exact: true });

  if ((await team.getAttribute('aria-expanded')) !== 'true') await team.click();
};

/** Clicks the sidebar link, then checks the page names itself, passes axe and threw nothing. */
const opensThroughSidebar = async (page: Page, href: string, errors: string[]) => {
  const link = page.locator(`a[href="${href}"]`).first();
  const label = (await link.innerText()).trim();

  expect(label).not.toBe('');
  await link.click();
  await expect(page).toHaveURL(href);
  await expect(page.locator('header').nth(1)).toContainText(new RegExp(label, 'i'));
  await expectAccessible(page);
  expect(errors).toEqual([]);
};

/** The list in a stable order, to compare with what a sidebar shows. */
const sorted = (list: string[]) => list.toSorted((a, b) => a.localeCompare(b));

const MAIN = [
  '/operation/inbox',
  '/operation/projects',
  '/operation/initiatives',
  '/operation/timesheet',
  '/operation/insights',
  '/operation/tasks',
];

const TEAM_PAGES = ['triage', 'projects', 'tasks', 'cycles'];

const SETTINGS = [
  '/operation/settings/teams',
  '/operation/settings/tags',
  '/operation/settings/general',
  '/operation/settings/github',
  '/operation/settings/receipts',
];

test('the sidebars list every page the specs open', async ({ page, errors }) => {
  await page.goto('/operation/tasks');
  await openTeam(page);

  const main = await sidebarLinks(page, /^\/operation\/[a-z-]+$/);
  const team = await sidebarLinks(page, /^\/operation\/team\/[^/]+\/[a-z-]+$/);

  expect(sorted(main.map(({ href }) => href))).toEqual(sorted(MAIN));
  expect(sorted(team.map(({ href }) => href.split('/').at(-1) ?? ''))).toEqual(sorted(TEAM_PAGES));

  await page.goto('/operation/settings/teams');

  const settings = await sidebarLinks(page, /^\/operation\/settings\/[a-z-]+$/);

  expect(sorted(settings.map(({ href }) => href))).toEqual(sorted(SETTINGS));
  expect(errors).toEqual([]);
});

for (const [index, href] of MAIN.entries()) {
  test(`${href} opens through the sidebar, names itself and passes axe`, async ({
    page,
    errors,
  }) => {
    // Starts on the other page, so the click is what opens this one.
    await page.goto(MAIN[(index + 1) % MAIN.length] ?? href);
    await opensThroughSidebar(page, href, errors);
  });
}

for (const name of TEAM_PAGES) {
  test(`the team's ${name} opens through the sidebar, names itself and passes axe`, async ({
    page,
    errors,
    operation,
  }) => {
    const [team] = (await operation.teams.list({ mine: true })).filter(
      (mine) => mine.name === TEAM.name,
    );

    expect(team).toBeDefined();
    await page.goto('/operation/projects');
    await openTeam(page);
    await opensThroughSidebar(page, `/operation/team/${team?.id}/${name}`, errors);
  });
}

for (const [index, href] of SETTINGS.entries()) {
  test(`${href} opens through the settings sidebar, names itself and passes axe`, async ({
    page,
    errors,
  }) => {
    await page.goto(SETTINGS[(index + 1) % SETTINGS.length] ?? href);
    await opensThroughSidebar(page, href, errors);
  });
}
