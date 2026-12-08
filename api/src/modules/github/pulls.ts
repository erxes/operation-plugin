import { and, eq, inArray, isNull, notInArray, or, sql } from 'drizzle-orm';
import { queuePullMerged } from '#/modules/discord/pullRequests.ts';
import type { Tx } from '#/db/client.ts';
import { liveSignal } from '#/db/core-functions.ts';
import { githubLinks, githubPulls, githubRepos } from '#/db/github.ts';
import { STATUS_TYPES, tasks, teams } from '#/db/schema.ts';
import { inOrder } from '#/lib/sequence.ts';
import { firstStatusOf } from '#/modules/statuses/statuses.ts';
import { updateTask } from '#/modules/tasks/service.ts';
import { teamKey } from '#/modules/teams/service.ts';
import type { PullEvent, ReviewEvent } from './payloads.ts';
import { type PullRefs, pullRefs } from './refs.ts';
import { addLinks, type App } from './store.ts';

// Pull requests to tasks: a pull request naming `ENG-12` links to that task, its state shows on
// the task, and (unless the organisation turned it off) opening it starts the task and merging
// it completes the tasks it closes.

type Named = { id: string; teamId: string; statusType: number; closes: boolean };

/**
 * The tasks the names point at. A key two teams share goes to the team working in this
 * repository, and to none when that doesn't settle it.
 */
const namedTasks = async (tx: Tx, refs: PullRefs, repoId: number): Promise<Named[]> => {
  if (refs.size === 0) return [];

  const teamRows = await tx.select({ id: teams.id, name: teams.name }).from(teams);

  const [home] = await tx
    .select({ teamId: githubRepos.teamId })
    .from(githubRepos)
    .where(eq(githubRepos.repoId, repoId));

  const teamOf = (key: string) => {
    const matches = teamRows.filter((team) => teamKey(team.name) === key);

    if (matches.length === 1) return matches[0]?.id;

    return matches.find((team) => team.id === home?.teamId)?.id;
  };

  const wanted = [...refs.values()].flatMap((ref) => {
    const teamId = teamOf(ref.key);

    return teamId ? [{ teamId, number: ref.number, closes: ref.closes }] : [];
  });

  if (wanted.length === 0) return [];

  const rows = await tx
    .select({
      id: tasks.id,
      teamId: tasks.teamId,
      number: tasks.number,
      statusType: tasks.statusType,
    })
    .from(tasks)
    .where(
      or(...wanted.map((ref) => and(eq(tasks.teamId, ref.teamId), eq(tasks.number, ref.number)))),
    );

  return rows.map((row) => ({
    ...row,
    closes: wanted.some(
      (ref) => ref.teamId === row.teamId && ref.number === row.number && ref.closes,
    ),
  }));
};

type PullState = 'open' | 'closed' | 'merged';

/** The status type the pull request moves a task to, or null to leave it. */
const moveFor = (state: PullState, task: Named, action: string) => {
  const opening = ['opened', 'reopened', 'ready_for_review', 'edited'].includes(action);

  const waiting =
    task.statusType === STATUS_TYPES.backlog || task.statusType === STATUS_TYPES.unstarted;

  const finished =
    task.statusType === STATUS_TYPES.completed || task.statusType === STATUS_TYPES.cancelled;

  if (state === 'open' && opening && waiting) return STATUS_TYPES.started;

  if (state === 'merged' && action === 'closed' && task.closes && !finished) {
    return STATUS_TYPES.completed;
  }

  return null;
};

type Pull = { app: App; installationId: number; event: PullEvent; state: PullState };

const linkFields = ({ installationId, event, state }: Pull) => {
  const pull = event.pull_request;

  return {
    installationId,
    repoFullName: event.repository.full_name,
    url: pull.html_url,
    title: pull.title,
    state,
    draft: pull.draft,
    branch: pull.head.ref,
    authorLogin: pull.user?.login ?? null,
    authorAvatarUrl: pull.user?.avatar_url ?? null,
    githubUpdatedAt: new Date(pull.updated_at),
  };
};

const ofPull = (event: PullEvent) =>
  and(
    eq(githubLinks.kind, 'pull'),
    eq(githubLinks.repoId, event.repository.id),
    eq(githubLinks.number, event.pull_request.number),
  );

/**
 * The pull request's links follow its names: a name removed unlinks that task unless a member
 * linked it by hand, a new one links it. Returns every task it stays linked to.
 */
const saveLinks = async (tx: Tx, pull: Pull, named: Named[]): Promise<Named[]> => {
  const where = ofPull(pull.event);
  const fields = linkFields(pull);
  const namedIds = named.map((task) => task.id);

  const dropped = await tx
    .delete(githubLinks)
    .where(
      and(
        where,
        eq(githubLinks.manual, false),
        namedIds.length ? notInArray(githubLinks.taskId, namedIds) : undefined,
      ),
    )
    .returning({ taskId: githubLinks.taskId });

  const kept = await tx.update(githubLinks).set(fields).where(where).returning({
    taskId: githubLinks.taskId,
    closes: githubLinks.closes,
    manual: githubLinks.manual,
  });

  await inOrder([true, false], (closes) => {
    const ids = named.filter((task) => task.closes === closes).map((task) => task.id);

    return ids.length
      ? tx
          .update(githubLinks)
          .set({ closes })
          .where(and(where, inArray(githubLinks.taskId, ids)))
      : Promise.resolve();
  });
  await addLinks(
    tx,
    pull.app.orgId,
    named
      .filter((task) => !kept.some((link) => link.taskId === task.id))
      .map((task) => ({
        ...fields,
        taskId: task.id,
        kind: 'pull' as const,
        repoId: pull.event.repository.id,
        number: pull.event.pull_request.number,
        closes: task.closes,
      })),
  );
  await liveSignal(
    tx,
    pull.app.orgId,
    ...[...dropped, ...kept].map((link) => `github.${link.taskId}`),
  );

  const byHand = kept.filter(
    (link) => link.manual && link.taskId && !namedIds.includes(link.taskId),
  );

  const handIds = byHand.flatMap((link) => (link.taskId ? [link.taskId] : []));

  const handTasks = handIds.length
    ? await tx
        .select({ id: tasks.id, teamId: tasks.teamId, statusType: tasks.statusType })
        .from(tasks)
        .where(inArray(tasks.id, handIds))
    : [];

  return [
    ...named,
    ...handTasks.map((task) => ({
      ...task,
      closes: byHand.some((link) => link.taskId === task.id && link.closes),
    })),
  ];
};

/**
 * The first delivery that shows the pull request merged tells the Discord channels of the team
 * working in its repository; a redelivery finds it told already.
 */
const announceMerge = async (tx: Tx, orgId: string, event: PullEvent, mergedAt: string) => {
  const [first] = await tx
    .update(githubPulls)
    .set({ mergedAt: new Date(mergedAt) })
    .where(
      and(
        eq(githubPulls.repoId, event.repository.id),
        eq(githubPulls.number, event.pull_request.number),
        isNull(githubPulls.mergedAt),
      ),
    )
    .returning({ number: githubPulls.number });

  const [repo] = first
    ? await tx
        .select({ teamId: githubRepos.teamId })
        .from(githubRepos)
        .where(eq(githubRepos.repoId, event.repository.id))
    : [];

  if (repo) await queuePullMerged(tx, orgId, repo.teamId, event, mergedAt);
};

/**
 * A pull request opened, edited, pushed to, closed or merged: its links follow it, and its tasks
 * move unless the organisation turned that off.
 */
export const applyPull = async (tx: Tx, app: App, installationId: number, event: PullEvent) => {
  const pr = event.pull_request;
  const pull: Pull = { app, installationId, event, state: pr.merged_at ? 'merged' : pr.state };

  const updatedAt = new Date(pr.updated_at);

  // The pull request's newest state moves forward only: no row back means GitHub sent a newer one
  // already, and this delivery changes nothing. The row stays locked until the links follow.
  const [current] = await tx
    .insert(githubPulls)
    .values({
      orgId: app.orgId,
      repoId: event.repository.id,
      number: pr.number,
      githubUpdatedAt: updatedAt,
    })
    .onConflictDoUpdate({
      target: [githubPulls.orgId, githubPulls.repoId, githubPulls.number],
      set: { githubUpdatedAt: updatedAt },
      setWhere: sql`${githubPulls.githubUpdatedAt} <= ${updatedAt}`,
    })
    .returning({ number: githubPulls.number });

  if (!current) return;

  if (pr.merged_at) await announceMerge(tx, app.orgId, event, pr.merged_at);

  const refs = pullRefs({ title: pr.title, body: pr.body, branch: pr.head.ref });
  const linked = await saveLinks(tx, pull, await namedTasks(tx, refs, event.repository.id));

  if (!app.movePullRequests) return;

  await inOrder(linked, async (task) => {
    const type = moveFor(pull.state, task, event.action);
    const status = type === null ? undefined : await firstStatusOf(tx, task.teamId, type);

    if (status) await updateTask(tx, { orgId: app.orgId }, task.id, { statusId: status.id });
  });
};

const REVIEWS: Record<string, string | null> = {
  approved: 'approved',
  changes_requested: 'changes_requested',
  dismissed: null,
};

/** A review's verdict shows on the tasks the pull request is linked to; comments change nothing. */
export const applyReview = async (tx: Tx, app: App, event: ReviewEvent) => {
  const state = event.action === 'dismissed' ? 'dismissed' : event.review.state.toLowerCase();

  if (!(state in REVIEWS)) return;

  const linked = await tx
    .update(githubLinks)
    .set({ review: REVIEWS[state] ?? null })
    .where(
      and(
        eq(githubLinks.kind, 'pull'),
        eq(githubLinks.repoId, event.repository.id),
        eq(githubLinks.number, event.pull_request.number),
      ),
    )
    .returning({ taskId: githubLinks.taskId });

  await liveSignal(tx, app.orgId, ...linked.map((link) => `github.${link.taskId}`));
};
