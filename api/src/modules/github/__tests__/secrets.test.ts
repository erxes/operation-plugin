import { describe, expect, it } from 'vite-plus/test';
import { openSecrets, sealSecrets } from '../secrets.ts';

const keys = { privateKey: '-----BEGIN RSA PRIVATE KEY-----', webhookSecret: 'hook-secret-1' };

describe("the GitHub App's secrets", () => {
  it('are stored encrypted and open for their own organisation only', () => {
    const sealed = sealSecrets('org-a', keys);

    expect(sealed).toMatch(/^v1:/);
    expect(sealed).not.toContain('hook-secret-1');
    expect(sealSecrets('org-a', keys)).not.toBe(sealed);
    expect(openSecrets('org-a', sealed)).toEqual(keys);
    expect(() => openSecrets('org-b', sealed)).toThrow('invalid tag');
    expect(() => openSecrets('org-a', `v1:${sealed.slice(4, -2)}xx`)).toThrow('invalid tag');
    expect(() => openSecrets('org-a', 'hook-secret-1')).toThrow('Unknown secret format');
  });
});
