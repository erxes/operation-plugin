import { and, eq, inArray } from 'drizzle-orm';
import { type Tx, uniqueViolation, withOrg } from '#/db/client.ts';
import { liveSignal } from '#/db/core-functions.ts';
import { githubInstallations, githubLinks, githubRepos } from '#/db/github.ts';
import { STATUS_TYPES, tasks } from '#/db/schema.ts';
import { firstStatusOf } from '#/modules/statuses/statuses.ts';
import { createTask, updateTask } from '#/modules/tasks/service.ts';
import { getTeam } from '#/modules/teams/service.ts';
import { createTriage } from '#/modules/triages/service.ts';
import { asInstallation, isGone, repoParams } from './client.ts';
import { GitHubEvent, type IssuesEvent } from './payloads.ts';
import { applyPull, applyReview } from './pulls.ts';
import { closedTypeOf } from './queue.ts';
import { addLinks, type App, getApp, saveInstallation } from './store.ts';

// GitHub to Operation: what each queued delivery changes. Every handler is safe to repeat, and an
// older delivery never overwrites what a newer one saved (`githubUpdatedAt`).

type Link = typeof githubLinks.$inferSelect;

/** What the task follows of its issue: its state and the title, as one snapshot has them. */
type Snapshot = { state: string; reason: string | null; title: string };

const OPEN_TYPES = new Set<number>([
  STATUS_TYPES.started,
  STATUS_TYPES.unstarted,
  STATUS_TYPES.backlog,
]);

/**
 * The status type the issue's change asks of a task now in `current`, or null to leave it: closed
 * is done or cancelled by its reason, reopened is to do unless the task is open already.
 */
const statusTypeFor = (before: Snapshot, after: Snapshot, current: number) => {
  if (after.state === before.state && after.reason === before.reason) return null;

  if (after.state === 'open') return OPEN_TYPES.has(current) ? null : STATUS_TYPES.unstarted;

  const type = closedTypeOf(after.reason);

  return type === current ? null : type;
};

/** The change was Operation's own (its app's bot): the task already has it. */
const ours = (app: App, event: IssuesEvent) =>
  event.sender.type === 'Bot' && event.sender.login === `${app.slug}[bot]`;

/**
 * The task follows what changed on GitHub between the saved snapshot and this one, whatever the
 * delivery's action: GitHub may deliver an edit before the close that came first.
 */
const moveTask = async (tx: Tx, app: App, taskId: string, before: Snapshot, after: Snapshot) => {
  const [task] = await tx.select().from(tasks).where(eq(tasks.id, taskId));

  if (!task) return;

  const type = statusTypeFor(before, after, task.statusType);
  const status = type === null ? undefined : await firstStatusOf(tx, task.teamId, type);
  const title = after.title.trim().slice(0, 500);
  const name = after.title !== before.title && title && title !== task.name ? title : undefined;

  if (!status && !name) return;

  await updateTask(tx, { orgId: app.orgId }, task.id, {
    ...(status && { statusId: status.id }),
    ...(name && { name }),
  });
};

const snapshotOf = (link: Pick<Link, 'state' | 'stateReason' | 'title'>): Snapshot => ({
  state: link.state,
  reason: link.state === 'closed' ? link.stateReason : null,
  title: link.title,
});

/**
 * An issue already linked: the link takes its state, and its task follows. The row stays locked
 * from the comparison to the write, so two deliveries of one issue apply one after the other.
 */
const applyIssue = async (tx: Tx, app: App, event: IssuesEvent) => {
  const { issue, repository } = event;

  const [link] = await tx
    .select()
    .from(githubLinks)
    .where(
      and(
        eq(githubLinks.kind, 'issue'),
        eq(githubLinks.repoId, repository.id),
        eq(githubLinks.number, issue.number),
      ),
    )
    .for('update');

  if (!link) return false;

  if (event.action === 'deleted' || event.action === 'transferred') {
    await tx.delete(githubLinks).where(eq(githubLinks.id, link.id));
  } else if (new Date(issue.updated_at) >= link.githubUpdatedAt) {
    const after = {
      title: issue.title,
      state: issue.state,
      stateReason: issue.state_reason ?? null,
    };

    await tx
      .update(githubLinks)
      .set({ ...after, githubUpdatedAt: new Date(issue.updated_at) })
      .where(eq(githubLinks.id, link.id));

    if (link.taskId && !ours(app, event)) {
      await moveTask(tx, app, link.taskId, snapshotOf(link), snapshotOf(after));
    }
  }

  await liveSignal(tx, app.orgId, `github.${link.taskId ?? link.triageId}`);

  return true;
};

/** The issue's text as GitHub renders it, which the task's editor reads; null when it has none. */
const issueHtml = async (app: App, installationId: number, event: IssuesEvent) => {
  const { data } = await asInstallation(app, installationId).request(
    'GET /repos/{owner}/{repo}/issues/{issue_number}',
    {
      ...repoParams(event.repository.full_name),
      issue_number: event.issue.number,
      mediaType: { format: 'html' },
    },
  );

  return data.body_html?.trim() ? data.body_html : null;
};

/** Thrown to roll an import back when another delivery of the issue got there first. */
class AlreadyImported extends Error {}

/**
 * A new issue in a repository whose team takes them: a triage request, or a task in the team's
 * backlog when the team doesn't take triage. Issues Operation opened itself are already tasks.
 */
const importIssue = async (app: App, installationId: number, event: IssuesEvent) => {
  const { issue, repository } = event;

  if (issue.performed_via_github_app?.id === app.appId) return;

  const [repo] = await withOrg(app.orgId, (tx) =>
    tx.select().from(githubRepos).where(eq(githubRepos.repoId, repository.id)),
  );

  if (!repo?.importIssues) return;

  const description = await issueHtml(app, installationId, event);
  const actor = { orgId: app.orgId };

  await withOrg(app.orgId, async (tx) => {
    const team = await getTeam(tx, repo.teamId);
    const fields = { teamId: team.id, name: issue.title.trim().slice(0, 500), description };

    const record = team.triageEnabled
      ? { triageId: (await createTriage(tx, actor, fields)).id }
      : {
          taskId: (
            await createTask(tx, actor, {
              ...fields,
              statusId: (await firstStatusOf(tx, team.id, STATUS_TYPES.backlog))?.id,
            })
          ).id,
        };

    const added = await addLinks(tx, app.orgId, [
      {
        ...record,
        kind: 'issue',
        installationId,
        repoId: repository.id,
        repoFullName: repository.full_name,
        number: issue.number,
        url: issue.html_url,
        title: issue.title,
        state: issue.state,
        stateReason: issue.state_reason ?? null,
        authorLogin: issue.user?.login ?? null,
        authorAvatarUrl: issue.user?.avatar_url ?? null,
        githubUpdatedAt: new Date(issue.updated_at),
      },
    ]);

    // Another delivery of the issue imported it while this one ran: roll this record back.
    if (added.length === 0) throw new AlreadyImported();
  }).catch((error: unknown) => {
    if (!(error instanceof AlreadyImported) && !uniqueViolation(error)) throw error;
  });
};

const applyIssuesEvent = async (app: App, installationId: number, event: IssuesEvent) => {
  const linked = await withOrg(app.orgId, (tx) => applyIssue(tx, app, event));

  if (!linked && event.action === 'opened') {
    await importIssue(app, installationId, event).catch((error: unknown) => {
      // The repository went out of the installation's reach since GitHub sent this.
      if (!isGone(error)) throw error;
    });
  }
};

/** The `github.event` job: one webhook GitHub delivered, as the webhook route queued it. */
export const applyEvent = async (orgId: string, payload: unknown) => {
  const delivery = GitHubEvent.parse(payload);
  const app = await withOrg(orgId, getApp);

  if (!app) return;

  switch (delivery.event) {
    case 'installation': {
      const { action, installation } = delivery.data;

      await withOrg(orgId, async (tx) => {
        if (action === 'deleted') {
          await tx
            .delete(githubInstallations)
            .where(eq(githubInstallations.installationId, installation.id));
        } else if (action === 'suspend') {
          await tx
            .update(githubInstallations)
            .set({ suspendedAt: new Date() })
            .where(eq(githubInstallations.installationId, installation.id));
        } else {
          await saveInstallation(tx, orgId, installation);
        }

        await liveSignal(tx, orgId, 'github');
      });

      return;
    }

    case 'installation_repositories': {
      const removed = delivery.data.repositories_removed.map((repo) => repo.id);

      if (removed.length === 0) return;

      // Repositories the installation no longer reaches stop sending their issues to teams.
      await withOrg(orgId, async (tx) => {
        await tx.delete(githubRepos).where(inArray(githubRepos.repoId, removed));
        await liveSignal(tx, orgId, 'github');
      });

      return;
    }

    case 'issues':
      return applyIssuesEvent(app, delivery.installationId, delivery.data);
    case 'pull_request':
      return withOrg(orgId, (tx) => applyPull(tx, app, delivery.installationId, delivery.data));
    case 'pull_request_review':
      return withOrg(orgId, (tx) => applyReview(tx, app, delivery.data));
  }
};
