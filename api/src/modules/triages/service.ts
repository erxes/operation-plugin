import { eq, max } from 'drizzle-orm';
import type { Tx } from '#/db/client.ts';
import { liveSignal } from '#/db/core-functions.ts';
import { triages } from '#/db/schema.ts';
import { notFound, refused } from '#/orpc.ts';
import { checkTags } from '#/modules/tags/tags.ts';
import { getTeam, lockTeam, teamMemberIds } from '#/modules/teams/service.ts';
import type { TimelineActor } from '#/modules/timeline.ts';
import { publishTriageCreated } from './events.ts';

type NewTriage = Pick<
  typeof triages.$inferInsert,
  'teamId' | 'name' | 'description' | 'priority' | 'tagIds' | 'customerId' | 'companyId'
>;

/**
 * A request to a team taking triage; the team's other members are notified. Without a member
 * (`actor.userId`), it came from outside erxes (a GitHub issue) and every member hears of it.
 */
export const createTriage = async (tx: Tx, actor: TimelineActor, input: NewTriage) => {
  const team = await getTeam(tx, input.teamId);

  if (!team.triageEnabled) throw refused("The team doesn't take triage requests");

  await checkTags(tx, input.tagIds);
  await lockTeam(tx, team.id);

  const [last] = await tx
    .select({ number: max(triages.number) })
    .from(triages)
    .where(eq(triages.teamId, team.id));

  const [triage] = await tx
    .insert(triages)
    .values({
      ...input,
      orgId: actor.orgId,
      number: (last?.number ?? 0) + 1,
      createdBy: actor.userId ?? null,
    })
    .returning();

  if (!triage) throw notFound('triage request');

  const userIds = (await teamMemberIds(tx, team.id)).filter((id) => id !== actor.userId);

  await publishTriageCreated(tx, actor, triage, team.name, userIds);
  await liveSignal(tx, actor.orgId, 'triages');

  return triage;
};
