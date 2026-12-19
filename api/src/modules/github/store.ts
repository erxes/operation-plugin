import { eq, getTableColumns } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { TIMELINES } from '#/core.ts';
import { EVENTS } from '#/events.ts';
import type { Tx } from '#/db/client.ts';
import { liveSignal, publishEvents } from '#/db/core-functions.ts';
import { githubApps, githubInstallations, githubLinks } from '#/db/github.ts';
import { refused } from '#/orpc.ts';
import { taskLink } from '#/modules/tasks/events.ts';
import type { InstallationData } from './payloads.ts';
import { openSecrets } from './secrets.ts';

// What the GitHub module reads and writes of its own tables, for its procedures, routes and jobs.

/** The organisation's GitHub App with its keys opened; null before it connects. */
export const getApp = async (tx: Tx) => {
  const [row] = await tx.select().from(githubApps);

  if (!row) return null;

  const { secrets, ...app } = row;

  return { ...app, ...openSecrets(app.orgId, secrets) };
};

export type App = NonNullable<Awaited<ReturnType<typeof getApp>>>;

export const requireApp = async (tx: Tx) => {
  const app = await getApp(tx);

  if (!app) throw refused('Connect GitHub first');

  return app;
};

/** An installation as GitHub describes it, saved or brought up to date. */
export const saveInstallation = async (tx: Tx, orgId: string, installation: InstallationData) => {
  const values = {
    accountLogin: installation.account?.login ?? '',
    accountAvatarUrl: installation.account?.avatar_url ?? null,
    repositorySelection: installation.repository_selection,
    suspendedAt: null,
  };

  await tx
    .insert(githubInstallations)
    .values({ orgId, installationId: installation.id, ...values })
    .onConflictDoUpdate({
      target: [githubInstallations.orgId, githubInstallations.installationId],
      set: values,
    });
  await liveSignal(tx, orgId, 'github');
};

const { orgId: _orgId, ...columns } = getTableColumns(githubLinks);

/** A link's columns without `orgId`, as procedures return them. */
export const linkColumns = columns;

/** A link as procedures return it. */
export const GitHubLink = createSelectSchema(githubLinks).omit({ orgId: true });

export type Link = typeof githubLinks.$inferSelect;

export type NewLink = Omit<typeof githubLinks.$inferInsert, 'id' | 'orgId'>;

const kindName = (kind: Link['kind']) => (kind === 'issue' ? 'issue' : 'pull request');

/**
 * Saves new links; an issue already on a record stays where it is. The tasks they land on get
 * "Linked on GitHub" on their timeline. Returns the links saved.
 */
export const addLinks = async (tx: Tx, orgId: string, links: NewLink[]) => {
  if (links.length === 0) return [];

  const added = await tx
    .insert(githubLinks)
    .values(links.map((link) => ({ ...link, orgId })))
    .onConflictDoNothing()
    .returning();

  await publishEvents(
    tx,
    added.flatMap((link) =>
      link.taskId
        ? [
            {
              orgId,
              type: EVENTS.taskGithubLinked,
              payload: { taskId: link.taskId, kind: link.kind, number: link.number, url: link.url },
              summary: `Linked ${kindName(link.kind)} ${link.repoFullName}#${link.number}`,
              entityType: TIMELINES.task,
              entityId: link.taskId,
              link: taskLink(link.taskId),
            },
          ]
        : [],
    ),
  );
  await liveSignal(tx, orgId, ...added.map((link) => `github.${link.taskId ?? link.triageId}`));

  return added;
};

/** The triage request's links, taken off it as it becomes a task (`restoreLinks` puts them back). */
export const takeTriageLinks = (tx: Tx, triageId: string) =>
  tx.delete(githubLinks).where(eq(githubLinks.triageId, triageId)).returning();

/** Links taken off a triage request, now on the task it became. */
export const restoreLinks = async (tx: Tx, taskId: string, links: Link[]) => {
  if (links.length === 0) return;

  await tx.insert(githubLinks).values(links.map((link) => ({ ...link, taskId, triageId: null })));
};
