import { z } from 'zod';
import { PERMISSIONS } from '#/core.ts';
import { asksCore } from '#/orpc.ts';

/** Who signed in to standalone Operation with erxes, for its header. */
export const Account = z.object({
  name: z.string().nullable(),
  email: z.string().nullable(),
  picture: z.string().nullable(),
  /** The organisation's subdomain in erxes. */
  organization: z.string().nullable(),
  /** erxes in the browser, for "Open erxes" and links to core's pages. */
  erxesUrl: z.string(),
});

export type Account = z.infer<typeof Account>;

/** The standalone sign-in's account; null inside erxes, which shows its own. */
export const account = asksCore(PERMISSIONS.teamView)
  .output(Account.nullable())
  .handler(({ context }) => context.account ?? null);
