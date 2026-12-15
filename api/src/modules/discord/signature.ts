import { createPublicKey, verify } from 'node:crypto';

// Discord signs each interaction with the application's Ed25519 key: the signature covers the
// timestamp followed by the raw body. Anything that does not verify is refused before it is read.

/** An interaction older than this, or as far ahead, is refused: a replay. */
const MAX_AGE_SECONDS = 5 * 60;

const PUBLIC_KEY = /^[\da-f]{64}$/i;

const SIGNATURE = /^[\da-f]{128}$/i;

const TIMESTAMP = /^\d{1,12}$/;

/** The application's `verify_key` (hex) as a key node:crypto checks with. */
const keyOf = (publicKey: string) =>
  createPublicKey({
    key: { kty: 'OKP', crv: 'Ed25519', x: Buffer.from(publicKey, 'hex').toString('base64url') },
    format: 'jwk',
  });

/** Discord signed `body` at `timestamp` with `publicKey`, within the last five minutes. */
export const isSignedByDiscord = (
  publicKey: string,
  headers: { signature: string; timestamp: string },
  body: string,
) => {
  const { signature, timestamp } = headers;

  if (!PUBLIC_KEY.test(publicKey) || !SIGNATURE.test(signature) || !TIMESTAMP.test(timestamp)) {
    return false;
  }

  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > MAX_AGE_SECONDS) return false;

  try {
    return verify(
      null,
      Buffer.from(`${timestamp}${body}`),
      keyOf(publicKey),
      Buffer.from(signature, 'hex'),
    );
  } catch {
    return false;
  }
};
