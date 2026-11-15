import type { PluginPlan } from '@erxes/core-contract';
import type { ErxesSignIn, PluginMember } from '@erxes/plugin-sdk';
import { z } from 'zod';
import type { CoreCaller } from './installed.ts';

type Plan = Pick<PluginPlan, 'tier' | 'access'>;

const OFF: Plan = { tier: null, access: 'off' };

const TTL_MS = 30_000;

/** Core's answers that mean Operation is closed here: off the plan, uninstalled, or the workspace disabled. */
const CLOSED = new Set(['NOT_IN_PLAN', 'NOT_INSTALLED', 'ORGANIZATION_DISABLED']);

const Coded = z.object({ code: z.string() });

/**
 * Operation's plan per organisation, from core (`saas.pluginPlan`), kept 30
 * seconds. "Sign in with erxes" tokens carry no plan, so standalone
 * Operation asks. A refusal that says Operation is closed reads as `off`;
 * core being unreachable throws.
 */
export const createPlans = (core: CoreCaller) => {
  const cache = new Map<string, { plan: Promise<Plan>; until: number }>();

  const ask = (orgId: string) =>
    core
      .forOrg(orgId)
      .saas.pluginPlan()
      .then(
        ({ tier, access }): Plan => ({ tier, access }),
        (error: unknown) => {
          if (CLOSED.has(Coded.safeParse(error).data?.code ?? '')) return OFF;

          throw error;
        },
      );

  return (orgId: string) => {
    const cached = cache.get(orgId);

    if (cached && cached.until > Date.now()) return cached.plan;

    const plan = ask(orgId);

    cache.set(orgId, { plan, until: Date.now() + TTL_MS });
    // Ask again next time rather than keep a failure.
    plan.catch(() => cache.delete(orgId));

    return plan;
  };
};

/** The member as inside erxes: the token's role and permissions, the plan's tier and access. */
export const withPlan = (signIn: ErxesSignIn, plan: Plan): PluginMember => ({
  userId: signIn.userId,
  orgId: signIn.orgId,
  role: signIn.role,
  permissions: signIn.permissions,
  can: (action) => signIn.can(action),
  tier: plan.tier,
  access: plan.access,
  canChange: () => plan.access === 'full' || plan.access === 'warning',
});
