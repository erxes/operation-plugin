import { User } from '@erxes/core-contract/users';
import { z } from 'zod';
import { PERMISSIONS } from '#/core.ts';
import { asksCore } from '#/orpc.ts';

/** What Operation shows of a team member: name, email and photo. */
export const Member = User.pick({
  id: true,
  email: true,
  username: true,
  fullName: true,
  avatarUrl: true,
  status: true,
});

export const Lookup = z.object({
  /** These records, whatever their state; else the active ones matching `search`. */
  ids: z.array(z.string().trim().min(1).max(64)).max(100).optional(),
  search: z.string().trim().max(200).optional(),
});

/** Core's list input for a lookup: by ids, or the first 30 that match. */
export const listInput = ({ ids, search }: z.infer<typeof Lookup>) =>
  ids
    ? { ids: ids.join(','), limit: ids.length || 1 }
    : { limit: 30, ...(search ? { search } : {}) };

/**
 * The organisation's team members, from core with Operation's own token
 * (`users:read`). Standalone Operation names and picks members with it,
 * since core's API takes no "Sign in with erxes" token.
 */
export const members = asksCore(PERMISSIONS.teamView)
  .input(Lookup)
  .output(z.array(Member))
  .handler(async ({ input, context: { core, member } }) => {
    if (input.ids?.length === 0) return [];

    const page = await core
      .forOrg(member.orgId)
      .users.list({ ...listInput(input), ...(input.ids ? {} : { isActive: true }) });

    return page.data;
  });
