import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { bytesToUtf8, managedNonce, utf8ToBytes } from '@noble/ciphers/utils.js';
import { z } from 'zod';
import { config } from '#/config.ts';

const VERSION = 'v1';

/** What GitHub gave the organisation's app when it was made: what signs its calls and webhooks. */
const AppSecrets = z.object({ privateKey: z.string().min(1), webhookSecret: z.string() });

export type AppSecrets = z.infer<typeof AppSecrets>;

/** XChaCha20-Poly1305 with a random nonce per message, under `SECRETS_KEY`, bound to the organisation. */
const cipherFor = (orgId: string) =>
  managedNonce(xchacha20poly1305)(config.secretsKey, utf8ToBytes(orgId));

/** The app's secrets as stored: encrypted, so a row copied into another organisation doesn't open. */
export const sealSecrets = (orgId: string, secrets: AppSecrets) =>
  `${VERSION}:${Buffer.from(cipherFor(orgId).encrypt(utf8ToBytes(JSON.stringify(secrets)))).toString('base64url')}`;

/** The secrets `sealSecrets` stored. */
export const openSecrets = (orgId: string, sealed: string) => {
  const [version, body] = sealed.split(':');

  if (version !== VERSION || !body) throw new Error('Unknown secret format');

  return AppSecrets.parse(
    JSON.parse(bytesToUtf8(cipherFor(orgId).decrypt(Buffer.from(body, 'base64url')))),
  );
};
