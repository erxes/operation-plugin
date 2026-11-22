import { createHash } from 'node:crypto';
import { CORE_API_PREFIX } from '@erxes/core-contract';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { vi } from 'vite-plus/test';
import { config, PLUGIN } from '#/config.ts';

/** A token core would issue to this plugin, of type `typ`, unsigned yet. */
const sign = (claims: Record<string, unknown>, typ: string) =>
  new SignJWT(claims)
    .setProtectedHeader({ alg: 'ES256', kid: 'test', typ })
    .setIssuer('erxes-core')
    .setAudience(PLUGIN)
    .setIssuedAt()
    .setExpirationTime('5m');

/** Answers a fetch the API makes, or passes with undefined: a stand-in for a service outside. */
type FetchHandler = (request: Request) => Promise<Response | undefined> | Response | undefined;

const handlers: FetchHandler[] = [];

/** Every fetch after this goes to `handler` first (`test/github.ts` stands in for GitHub with it). */
export const onFetch = (handler: FetchHandler) => {
  handlers.push(handler);
};

const handled = async (request: Request, index = 0): Promise<Response | undefined> => {
  const handler = handlers[index];

  if (!handler) return undefined;

  return (await handler(request.clone())) ?? handled(request, index + 1);
};

const sha256 = (body: string) => createHash('sha256').update(body).digest('base64url');

/**
 * Stands in for core's signing key: core's JWKS address answers with a test key, the handlers
 * `onFetch` adds answer theirs, and every other fetch goes through. Returns signers of what core
 * would send: a member's session token, a job delivery (its body and the token that signs it),
 * and a call it forwards to the public route.
 */
export const fakeCore = async () => {
  const { privateKey, publicKey } = await generateKeyPair('ES256');
  const key = { ...(await exportJWK(publicKey)), kid: 'test', alg: 'ES256', use: 'sig' };
  const jwks = `${config.coreUrl.replace(/\/+$/, '')}${CORE_API_PREFIX}/.well-known/jwks.json`;
  const passThrough = globalThis.fetch;

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = new Request(input, init);

    if (request.url === jwks) return Response.json({ keys: [key] });

    return (await handled(request)) ?? passThrough(input, init);
  });

  const session = (orgId: string, userId: string, permissions: string[]) =>
    sign(
      {
        org: orgId,
        role: 'member',
        permissions,
        tier: 'pro',
        access: 'full',
        saas: false,
        bundles: [],
      },
      'erxes-plugin-session+jwt',
    )
      .setSubject(userId)
      .sign(privateKey);

  /** One attempt of `name` for `orgId`; `body` is what core POSTs, `token` signs it. */
  const job = async (
    orgId: string,
    name: string,
    jobId = `job-${orgId}`,
    payload: unknown = {},
  ) => {
    const body = JSON.stringify({ jobId, orgId, name, attempt: 1, payload });

    return {
      body,
      token: await sign({ sha: sha256(body), job: jobId, org: orgId }, 'erxes-core-job+jwt').sign(
        privateKey,
      ),
    };
  };

  /** The token core sends with a public call for `orgId` carrying `body` ('' without one). */
  const publicCall = (orgId: string, body = '') =>
    sign({ org: orgId, public: `call-${orgId}`, sha: sha256(body) }, 'erxes-core-public+jwt')
      .setSubject(`public:call-${orgId}`)
      .sign(privateKey);

  return { session, job, publicCall };
};
