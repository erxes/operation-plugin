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

/**
 * Stands in for core's signing key: core's JWKS address answers with a test key, and every
 * other fetch goes through. Returns signers of what core would send: a member's session
 * token, and a job delivery (its body and the token that signs it).
 */
export const fakeCore = async () => {
  const { privateKey, publicKey } = await generateKeyPair('ES256');
  const key = { ...(await exportJWK(publicKey)), kid: 'test', alg: 'ES256', use: 'sig' };
  const jwks = `${config.coreUrl.replace(/\/+$/, '')}${CORE_API_PREFIX}/.well-known/jwks.json`;
  const passThrough = globalThis.fetch;

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = input instanceof Request ? input.url : input.toString();

    return url === jwks ? Response.json({ keys: [key] }) : passThrough(input, init);
  });

  const session = (orgId: string, userId: string, permissions: string[]) =>
    sign(
      { org: orgId, role: 'member', permissions, tier: 'pro', access: 'full' },
      'erxes-plugin-session+jwt',
    )
      .setSubject(userId)
      .sign(privateKey);

  /** One attempt of `name` for `orgId`; `body` is what core POSTs, `token` signs it. */
  const job = async (orgId: string, name: string, jobId = `job-${orgId}`) => {
    const body = JSON.stringify({ jobId, orgId, name, attempt: 1, payload: {} });
    const sha = createHash('sha256').update(body).digest('base64url');

    return {
      body,
      token: await sign({ sha, job: jobId, org: orgId }, 'erxes-core-job+jwt').sign(privateKey),
    };
  };

  return { session, job };
};
