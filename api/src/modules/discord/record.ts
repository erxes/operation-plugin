import { recordLabel } from '@erxes/core-contract';
import { and, eq, inArray, or } from 'drizzle-orm';
import { core } from '#/core.ts';
import { type Tx, withOrg } from '#/db/client.ts';
import { githubLinks } from '#/db/github.ts';
import { STATUS_TYPES, statuses, tasks, teams, triages } from '#/db/schema.ts';
import { logger } from '#/logger.ts';
import { taskLink } from '#/modules/tasks/events.ts';
import { triageLink } from '#/modules/triages/events.ts';
import { teamKey } from '#/modules/teams/service.ts';
import type { CardRecord, CardState } from './card.ts';

// The task or triage request a card shows, read as it stands when the job runs: its own fields in
// the job's transaction, the people's names from core after it.

type Task = typeof tasks.$inferSelect;

type Triage = typeof triages.$inferSelect;

/** The record with its team, status and GitHub issue; null once it was deleted. */
export const loadRecord = async (tx: Tx, id: string) => {
  const [task] = await tx
    .select({ row: tasks, teamName: teams.name, statusName: statuses.name })
    .from(tasks)
    .innerJoin(teams, eq(teams.id, tasks.teamId))
    .leftJoin(statuses, eq(statuses.id, tasks.statusId))
    .where(eq(tasks.id, id));

  const [triage] = task
    ? []
    : await tx
        .select({ row: triages, teamName: teams.name })
        .from(triages)
        .innerJoin(teams, eq(teams.id, triages.teamId))
        .where(eq(triages.id, id));

  if (!task && !triage) return null;

  const [issue] = await tx
    .select({ number: githubLinks.number, url: githubLinks.url })
    .from(githubLinks)
    .where(
      and(
        eq(githubLinks.kind, 'issue'),
        or(eq(githubLinks.taskId, id), eq(githubLinks.triageId, id)),
      ),
    );

  const github = issue ?? null;

  if (task) {
    return { kind: 'task' as const, ...task, statusName: task.statusName ?? '', github };
  }

  if (!triage) return null;

  return { kind: 'triage' as const, ...triage, github };
};

export type LoadedRecord = NonNullable<Awaited<ReturnType<typeof loadRecord>>>;

const stateOfTask = (task: Task): CardState => {
  if (task.statusType === STATUS_TYPES.completed) return 'completed';

  return task.statusType === STATUS_TYPES.cancelled ? 'cancelled' : 'open';
};

const isDeclined = (triage: Triage) => triage.status === STATUS_TYPES.cancelled;

/** A name core answers, or null when core can't (it is down, or the person is gone). */
const named = async (what: string, ask: () => Promise<string | null>) =>
  ask().catch((error: unknown) => {
    logger.warn({ err: error, what }, 'could not read a name from core for a Discord card');

    return null;
  });

/** Members' names by id, from core. */
export const memberNames = async (orgId: string, ids: (string | null)[]) => {
  const wanted = [...new Set(ids.filter((id): id is string => Boolean(id)))];

  if (wanted.length === 0) return new Map<string, string>();

  try {
    const page = await core.forOrg(orgId).users.list({ ids: wanted.join(','), limit: 100 });

    return new Map(
      page.data.flatMap((user) => {
        const label = recordLabel('member', user);

        return label ? [[user.id, label] as const] : [];
      }),
    );
  } catch (error) {
    logger.warn({ err: error, orgId }, 'could not read member names from core for a Discord card');

    return new Map<string, string>();
  }
};

/** The names of the teams a task moved between; a team deleted since is "another team". */
export const teamNames = (orgId: string, move: { fromTeamId: string; toTeamId: string }) =>
  withOrg(orgId, async (tx) => {
    const rows = await tx
      .select({ id: teams.id, name: teams.name })
      .from(teams)
      .where(inArray(teams.id, [move.fromTeamId, move.toTeamId]));

    const name = (id: string) => rows.find((row) => row.id === id)?.name ?? 'another team';

    return { from: name(move.fromTeamId), to: name(move.toTeamId) };
  });

/** The card's fields for `record`, with the customer's and company's names from core. */
export const cardRecordOf = async (
  orgId: string,
  record: LoadedRecord,
  names: Map<string, string>,
  webOrigin: string,
): Promise<CardRecord> => {
  const { row } = record;
  const client = core.forOrg(orgId);

  const [customerName, companyName] = await Promise.all([
    row.customerId
      ? named('customer', async () =>
          recordLabel('customer', await client.customers.get({ id: row.customerId ?? '' })),
        )
      : null,
    row.companyId
      ? named('company', async () =>
          recordLabel('company', await client.companies.get({ id: row.companyId ?? '' })),
        )
      : null,
  ]);

  const shared = {
    name: row.name,
    description: row.description,
    priority: row.priority,
    teamName: record.teamName,
    customerName,
    companyName,
    github: record.github,
  };

  if (record.kind === 'task') {
    const task = record.row;

    return {
      ...shared,
      kind: 'task',
      label: `${teamKey(record.teamName)}-${task.number}`,
      statusName: record.statusName,
      state: stateOfTask(task),
      assigneeName: task.assigneeId ? (names.get(task.assigneeId) ?? 'Unknown member') : null,
      targetDate: task.targetDate,
      declineReason: null,
      link: `${webOrigin}${taskLink(task.id)}`,
    };
  }

  const triage = record.row;
  const declined = isDeclined(triage);

  return {
    ...shared,
    kind: 'triage',
    label: `Request #${triage.number}`,
    statusName: declined ? 'Declined' : 'Triage',
    state: declined ? 'cancelled' : 'triage',
    assigneeName: null,
    targetDate: null,
    declineReason: declined ? triage.declineReason : null,
    link: `${webOrigin}${triageLink(triage)}`,
  };
};
