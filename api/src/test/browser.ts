import { request as httpRequest } from 'node:http';
import { createCoreClient } from '@erxes/plugin-sdk';
import { createORPCClient } from '@orpc/client';
import { RPCLink } from '@orpc/client/fetch';
import type { StandaloneSettings } from '#/config.ts';
import { registerOrg } from '#/db/orgs.ts';
import type { Client } from '#/router.ts';
import { createStandaloneApp } from '#/standalone/app.ts';
import { coreInstallCheck } from '#/standalone/installed.ts';
import { type FakeCore, listen } from './fake-core.ts';

/** Standalone Operation's address in the tests' browsers: one host per organisation. */
export const TEMPLATE = 'https://{subdomain}.operation.example.test';

/** The host an organisation's standalone Operation has; its subdomain is its id unless the fake says otherwise. */
export const hostOf = (subdomain: string) => `${subdomain}.operation.example.test`;

/** Core's address in browsers (the fake core answers servers at its own). */
export const ERXES = 'https://erxes.example.test';

/** Standalone Operation on a free port, talking to the fake core; `url` may be fixed, `org` its organisation. */
export const startStandalone = async (
  fake: FakeCore,
  site: Pick<StandaloneSettings, 'url' | 'org'> = { url: TEMPLATE, org: null },
) => {
  const settings: StandaloneSettings = {
    ...site,
    coreUrl: ERXES,
    port: 0,
    sessionSecret: 'standalone-test-secret-'.padEnd(40, 'x'),
    appDir: undefined,
    trustProxyHops: 0,
  };

  const core = createCoreClient({
    coreUrl: fake.url,
    plugin: 'operation',
    clientSecret: 'test-secret-'.padEnd(32, 'x'),
  });

  const installed = coreInstallCheck(core);

  const served = await listen(
    createStandaloneApp({ settings, coreUrl: fake.url, core, installed }),
  );

  return {
    ...served,
    /** Operation hears of the organisation, as a member's request inside erxes would tell it. */
    introduce: async (orgId: string) => registerOrg(orgId, await installed(orgId)),
  };
};

const EXPIRED = /expires=thu, 01 jan 1970/i;

/** Answers `fetch`'s way over node:http, which lets a test name the Host as a browser does. */
const fetchAt =
  (host: string) =>
  async (input: Request): Promise<Response> => {
    const body = input.body ? Buffer.from(await input.arrayBuffer()) : undefined;
    const headers = { ...Object.fromEntries(input.headers), host };

    return new Promise((resolve, reject) => {
      const outgoing = httpRequest(input.url, { method: input.method, headers }, (incoming) => {
        const chunks: Buffer[] = [];

        incoming.on('data', (chunk: Buffer) => chunks.push(chunk));
        incoming.on('end', () => {
          const answer = new Headers();

          for (const [name, value] of Object.entries(incoming.headers)) {
            for (const one of [value ?? []].flat()) answer.append(name, one);
          }

          const status = incoming.statusCode ?? 500;
          const empty = status === 204 || status === 304;

          resolve(new Response(empty ? null : Buffer.concat(chunks), { status, headers: answer }));
        });
      });

      outgoing.on('error', reject);
      outgoing.end(body);
    });
  };

/** The standalone Operation a member's browser sees on `host`: cookies kept, its origin sent. */
export const browserOf = (base: string, host: string) => {
  const jar = new Map<string, string>();
  const origin = `https://${host}`;
  const send0 = fetchAt(host);

  const keep = (response: Response) => {
    for (const line of response.headers.getSetCookie()) {
      const [pair = ''] = line.split(';');
      const name = pair.slice(0, pair.indexOf('='));
      const value = pair.slice(pair.indexOf('=') + 1);

      if (!value || EXPIRED.test(line)) jar.delete(name);
      else jar.set(name, value);
    }

    return response;
  };

  const withCookies = (init?: ConstructorParameters<typeof Headers>[0]) => {
    const headers = new Headers(init);

    if (jar.size && !headers.has('cookie'))
      headers.set('cookie', [...jar].map(([name, value]) => `${name}=${value}`).join('; '));

    if (!headers.has('origin')) headers.set('origin', origin);

    return headers;
  };

  const send = async (path: string, init: RequestInit = {}) =>
    keep(
      await send0(
        new Request(new URL(path, base), { ...init, headers: withCookies(init.headers) }),
      ),
    );

  /** The procedures, as standalone Operation's page calls them. */
  const client: Client = createORPCClient(
    new RPCLink({
      url: `${base}/api/rpc`,
      fetch: async (request) =>
        keep(await send0(new Request(request, { headers: withCookies(request.headers) }))),
    }),
  );

  /** "Sign in with erxes": through core's authorize page as `userId`, back to the callback. */
  const signIn = async (fake: FakeCore, userId: string, returnTo = '/operation/tasks') => {
    const start = await send(`/auth/erxes?returnTo=${encodeURIComponent(returnTo)}`);
    const location = start.headers.get('location') ?? '';

    if (!location.startsWith(ERXES)) return { start, location, callback: start };

    const { code, state } = fake.authorize(location, userId);
    const callback = await send(`/auth/callback?code=${code}&state=${state}`);

    return { start, location, callback };
  };

  return { jar, send, client, signIn };
};

export type Browser = ReturnType<typeof browserOf>;
