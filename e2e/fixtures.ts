import { AxeBuilder } from '@axe-core/playwright';
import type { Client } from '@operation/api';
import { CORE_API_PREFIX, coreContract } from '@erxes/core-contract';
import { createORPCClient } from '@orpc/client';
import { RPCLink } from '@orpc/client/fetch';
import type { ContractRouterClient } from '@orpc/contract';
import { OpenAPILink } from '@orpc/openapi-client/fetch';
import { test as base, expect, type APIRequestContext, type Page } from '@playwright/test';
import { resolve } from 'node:path';
import { unique } from './helpers.ts';

export const OWNER_STATE = resolve(import.meta.dirname, 'test-results/.auth/owner.json');

/** Where this host reaches the plugin: `pluginURL` in playwright.config.ts. */
export interface PluginOptions {
  pluginURL: string;
}

/** Playwright's request context as `fetch`, so calls share the page's session cookie. */
const fetchWith =
  (request: APIRequestContext, headers: Record<string, string>) =>
  async (url: string, init: { method: string; headers: Headers; body?: ArrayBuffer }) => {
    const response = await request.fetch(url, {
      method: init.method,
      headers: { ...Object.fromEntries(init.headers), ...headers },
      data: init.body ? Buffer.from(init.body) : undefined,
    });

    // A 204 must have no body at all, not an empty one.
    const body = await response.text();

    return new Response(body || null, { status: response.status(), headers: response.headers() });
  };

/**
 * Core's typed client. Writes carry the header browsers send, which core's CSRF check reads.
 */
export const coreClient = (request: APIRequestContext, baseURL: string | undefined) => {
  const send = fetchWith(request, { 'sec-fetch-site': 'same-origin' });

  const client: ContractRouterClient<typeof coreContract> = createORPCClient(
    new OpenAPILink(coreContract, {
      url: `${baseURL ?? ''}${CORE_API_PREFIX}`,
      fetch: async (call) =>
        send(call.url, {
          method: call.method,
          headers: call.headers,
          body: call.body ? await call.arrayBuffer() : undefined,
        }),
    }),
  );

  return client;
};

/**
 * The plugin's typed client as the signed-in member: core issues the session token,
 * as it does for the plugin's UI.
 */
export const pluginClient = async (
  request: APIRequestContext,
  baseURL: string | undefined,
  pluginURL: string,
) => {
  const { token } = await coreClient(request, baseURL).plugins.session({ name: 'operation' });
  const send = fetchWith(request, { authorization: `Bearer ${token}` });

  const client: Client = createORPCClient(
    new RPCLink({
      url: `${pluginURL}/api/rpc`,
      fetch: async (call) =>
        send(call.url, {
          method: call.method,
          headers: call.headers,
          body: call.method === 'GET' ? undefined : await call.arrayBuffer(),
        }),
    }),
  );

  return client;
};

/**
 * Fails on serious or critical axe violations on the page as it is now, listing
 * each rule with the elements that break it.
 */
export const expectAccessible = async (page: Page) => {
  // Colours are checked at rest, on the loaded page: no skeleton shows, and every animation that
  // ends has ended (spinners loop forever), three checks 100 ms apart in a row, so a part that
  // loads late (a list's saved views) has settled too.
  await page.evaluate(() => {
    document.body.dataset.e2eCalm = '0';
  });
  await page.waitForFunction(
    () => {
      const settled =
        ![...document.querySelectorAll('.animate-pulse')].some((element) =>
          element.checkVisibility(),
        ) &&
        document
          .getAnimations()
          .every(
            (animation) =>
              animation.playState !== 'running' ||
              animation.effect?.getTiming().iterations === Infinity,
          );

      const calm = settled ? Number(document.body.dataset.e2eCalm ?? 0) + 1 : 0;

      document.body.dataset.e2eCalm = String(calm);

      return calm >= 3;
    },
    undefined,
    { polling: 100 },
  );

  const { violations } = await new AxeBuilder({ page }).analyze();

  const blocking = violations
    .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
    .map(
      (violation) =>
        `${violation.id} (${violation.impact}): ${violation.help}\n${violation.nodes
          .map(
            (node) =>
              `  ${node.target.join(' ')}\n    ${node.html.slice(0, 200)}\n    ${node.failureSummary ?? ''}`,
          )
          .join('\n')}`,
    );

  expect(blocking, `axe on ${page.url()}`).toEqual([]);
};

type Team = Awaited<ReturnType<Client['teams']['create']>>;

export const test = base.extend<
  { api: ReturnType<typeof coreClient>; operation: Client; errors: string[]; team: Team },
  PluginOptions
>({
  pluginURL: ['http://localhost:3399', { option: true, scope: 'worker' }],
  api: async ({ page, baseURL }, use) => {
    await use(coreClient(page.request, baseURL));
  },
  operation: async ({ page, baseURL, pluginURL }, use) => {
    await use(await pluginClient(page.request, baseURL, pluginURL));
  },
  // What went wrong in the page, in every spec: uncaught errors, console errors and React's
  // warnings, and requests answered 4xx or 5xx. A spec that ends with any fails.
  errors: [
    async ({ page }, use) => {
      const errors: string[] = [];

      page.on('pageerror', (error) => errors.push(error.message));
      page.on('console', (message) => {
        if (message.type() === 'error' || message.type() === 'warning') {
          errors.push(`${message.type()}: ${message.text()}`);
        }
      });
      page.on('response', (response) => {
        if (response.status() >= 400) {
          errors.push(`${response.status()} ${response.request().method()} ${response.url()}`);
        }
      });
      await use(errors);
      expect(errors, 'errors in the page').toEqual([]);
    },
    { auto: true },
  ],
  // A team of the owner's own for one test, with triage and cycles on. It goes when the test
  // ends, so the owner's sidebar doesn't grow with every spec. The page leaves first: it would
  // refetch the removed team on the live signal and get a 404.
  team: async ({ page, operation }, use, info) => {
    const name = unique(`Team ${info.project.name}`);
    const team = await operation.teams.create({ name, triageEnabled: true, cycleEnabled: true });

    await use(team);
    await page.goto('about:blank');
    await operation.teams.remove({ id: team.id });
  },
});

export { expect };
