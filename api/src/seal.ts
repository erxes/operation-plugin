import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

/** SHA-256 in hex: how a session's cookie secret is kept. */
export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

/** A random secret for a cookie, URL-safe. */
export const randomSecret = () => randomBytes(32).toString('base64url');

export type Sealer = ReturnType<typeof createSealer>;

/**
 * AES-256-GCM with a key from `secret` (OPERATION_SESSION_SECRET): it seals
 * core's tokens and the sign-in cookie. `open` answers null for anything it
 * didn't seal with that secret.
 */
export const createSealer = (secret: string) => {
  const key = createHash('sha256').update(secret).digest();

  return {
    seal: (value: string) => {
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', key, iv);
      const sealed = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);

      return [iv, cipher.getAuthTag(), sealed].map((part) => part.toString('base64url')).join('.');
    },
    open: (value: string): string | null => {
      const [iv, tag, sealed, ...rest] = value
        .split('.')
        .map((part) => Buffer.from(part, 'base64url'));

      if (!iv || !tag || !sealed || rest.length) return null;

      try {
        const decipher = createDecipheriv('aes-256-gcm', key, iv);

        decipher.setAuthTag(tag);

        return Buffer.concat([decipher.update(sealed), decipher.final()]).toString('utf8');
      } catch {
        // A forged or foreign value: the tag doesn't match.
        return null;
      }
    },
  };
};
