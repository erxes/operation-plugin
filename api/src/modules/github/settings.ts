import { asc, eq, getTableColumns } from 'drizzle-orm';
import { createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { AUDIT, PERMISSIONS } from '#/core.ts';
import { uniqueViolation, withOrg } from '#/db/client.ts';
import { liveSignal, recordAudit } from '#/db/core-functions.ts';
import { githubApps, githubInstallations, githubRepos } from '#/db/github.ts';
import { inOrder } from '#/lib/sequence.ts';
import { logger } from '#/logger.ts';
import {
  conflict,
  found,
  notFound,
  reads,
  readsOutside,
  writes,
  writesThroughCore,
} from '#/orpc.ts';
import { Id } from '#/modules/shared.ts';
import { getTeam } from '#/modules/teams/service.ts';
import { asApp, asInstallation, asMemberError, isGone, repoParams } from './client.ts';
import { getApp, requireApp } from './store.ts';

// Settings › GitHub: the connection, its installations, and which team works in which repository.

const { secrets: _secrets, orgId: _org, ...appColumns } = getTableColumns(githubApps);

const { orgId: _o, ...installationColumns } = getTableColumns(githubInstallations);
const { orgId: _r, ...repoColumns } = getTableColumns(githubRepos);

const AppInfo = createSelectSchema(githubApps).omit({ orgId: true, secrets: true });

const Installation = createSelectSchema(githubInstallations).omit({ orgId: true });
const Repo = createSelectSchema(githubRepos).omit({ orgId: true });

/** The connection without its keys: GitHub's secrets never leave the API. */
const get = reads(PERMISSIONS.teamView)
  .route({
    summary: 'Get the GitHub connection without its keys, its installations, and team repositories',
  })
  .input(z.object({}))
  .output(
    z.object({
      app: AppInfo.nullable(),
      installations: z.array(Installation),
      repos: z.array(Repo),
    }),
  )
  .handler(async ({ context: { tx } }) => ({
    app: (await tx.select(appColumns).from(githubApps))[0] ?? null,
    installations: await tx
      .select(installationColumns)
      .from(githubInstallations)
      .orderBy(asc(githubInstallations.createdAt)),
    repos: await tx.select(repoColumns).from(githubRepos).orderBy(asc(githubRepos.fullName)),
  }));

const update = writes(PERMISSIONS.githubManage)
  .route({
    summary: 'Turn on or off pull requests moving the tasks they name to started and completed',
  })
  .input(z.object({ movePullRequests: z.boolean() }))
  .output(AppInfo)
  .handler(async ({ input, context: { tx, member } }) => {
    const [app] = await tx.update(githubApps).set(input).returning(appColumns);

    await liveSignal(tx, member.orgId, 'github');

    return found(app, 'GitHub connection');
  });

/**
 * Removes the app from every account it was installed on and forgets it. The app itself stays on
 * GitHub (only its owner can delete it there); the links on tasks stay, frozen.
 */
const disconnect = writesThroughCore(PERMISSIONS.githubManage)
  .route({
    summary:
      'Uninstall the GitHub app everywhere and forget it; task links stay, frozen; records audit',
  })
  .input(z.object({}))
  .output(z.object({ htmlUrl: z.string() }))
  .handler(async ({ context: { member } }) => {
    const { app, installations } = await withOrg(member.orgId, async (tx) => ({
      app: await requireApp(tx),
      installations: await tx.select().from(githubInstallations),
    }));

    await inOrder(installations, (installation) =>
      asApp(app)
        .request('DELETE /app/installations/{installation_id}', {
          installation_id: installation.installationId,
        })
        .catch((error: unknown) => {
          if (!isGone(error)) throw error;
        }),
    );

    await withOrg(member.orgId, async (tx) => {
      await tx.delete(githubApps);
      await recordAudit(tx, member, AUDIT.githubDisconnected, {
        type: 'github_app',
        id: String(app.appId),
        label: app.name,
      });
      await liveSignal(tx, member.orgId, 'github', 'tasks');
    });

    return { htmlUrl: app.htmlUrl };
  });

const Available = z.object({
  installationId: z.number(),
  repoId: z.number(),
  fullName: z.string(),
  private: z.boolean(),
});

type Available = z.infer<typeof Available>;

/** Every repository one installation reaches, a page of 100 at a time. */
const reposOf = async (
  app: Awaited<ReturnType<typeof requireApp>>,
  installationId: number,
  page = 1,
): Promise<Available[]> => {
  const { data } = await asInstallation(app, installationId).request(
    'GET /installation/repositories',
    { per_page: 100, page },
  );

  const repos = data.repositories.map((repo) => ({
    installationId,
    repoId: Number(repo.id),
    fullName: repo.full_name,
    private: repo.private,
  }));

  return page * 100 < data.total_count
    ? [...repos, ...(await reposOf(app, installationId, page + 1))]
    : repos;
};

/**
 * The repositories the app can reach, from GitHub, for the "Add repository" picker. None before
 * the organisation connects, or once it disconnected while a page still showed the picker.
 */
const repositories = readsOutside(PERMISSIONS.githubManage)
  .route({
    summary: 'List the repositories the GitHub app can reach, fetched from GitHub, sorted by name',
  })
  .input(z.object({}))
  .output(z.array(Available))
  .handler(async ({ context: { member } }) => {
    const { app, installations } = await withOrg(member.orgId, async (tx) => ({
      app: await getApp(tx),
      installations: await tx.select().from(githubInstallations),
    }));

    if (!app) return [];

    const all: Available[] = [];

    await inOrder(installations, async (installation) => {
      all.push(
        ...(await reposOf(app, installation.installationId).catch((error: unknown) => {
          if (!isGone(error)) throw error;

          logger.warn(
            { err: error, installationId: installation.installationId },
            'installation gone',
          );

          return [];
        })),
      );
    });

    return all.toSorted((a, b) => a.fullName.localeCompare(b.fullName));
  });

const RepoOptions = z.object({ importIssues: z.boolean(), createIssues: z.boolean() });

/** A unique index the change hit, told as the member would put it. */
const repoConflict = (error: unknown) => {
  const index = uniqueViolation(error);

  if (index === 'operation_github_repos_repo_key') {
    return conflict('A team works in this repository already');
  }

  if (index === 'operation_github_repos_creates_key') {
    return conflict('The team opens issues in another repository already');
  }

  return error;
};

/** A team starts working in a repository; GitHub confirms the installation reaches it. */
const addRepo = writesThroughCore(PERMISSIONS.githubManage)
  .route({
    summary: 'Add a repository a team works in, after GitHub confirms the installation reaches it',
  })
  .input(
    RepoOptions.extend({
      teamId: Id,
      installationId: z.number().int(),
      repoId: z.number().int(),
      fullName: z.string().regex(/^[\w.-]+\/[\w.-]+$/, 'Not a repository name'),
    }),
  )
  .output(Repo)
  .handler(async ({ input, context: { member } }) => {
    const app = await withOrg(member.orgId, async (tx) => {
      await getTeam(tx, input.teamId);

      return requireApp(tx);
    });

    const { data: repo } = await asInstallation(app, input.installationId)
      .request('GET /repos/{owner}/{repo}', repoParams(input.fullName))
      .catch((error: unknown) => {
        throw asMemberError(error, 'repository');
      });

    // A renamed repository keeps its id: the id is what counts.
    if (Number(repo.id) !== input.repoId) throw notFound('repository');

    return withOrg(member.orgId, async (tx) => {
      const [saved] = await tx
        .insert(githubRepos)
        .values({ ...input, orgId: member.orgId, fullName: repo.full_name, private: repo.private })
        .returning(repoColumns);

      await liveSignal(tx, member.orgId, 'github');

      return found(saved, 'repository');
    }).catch((error: unknown) => {
      throw repoConflict(error);
    });
  });

const updateRepo = writes(PERMISSIONS.githubManage)
  .route({
    summary: "Change a team repository's team, issue import, or whether it opens issues for tasks",
  })
  .input(RepoOptions.partial().extend({ id: Id, teamId: Id.optional() }))
  .output(Repo)
  .handler(async ({ input: { id, ...changes }, context: { tx, member } }) => {
    if (changes.teamId) await getTeam(tx, changes.teamId);

    const [saved] = await tx
      .update(githubRepos)
      .set(changes)
      .where(eq(githubRepos.id, id))
      .returning(repoColumns)
      .catch((error: unknown) => {
        throw repoConflict(error);
      });

    await liveSignal(tx, member.orgId, 'github');

    return found(saved, 'repository');
  });

const removeRepo = writes(PERMISSIONS.githubManage)
  .route({ summary: 'Stop a team working in a repository; nothing changes on GitHub' })
  .input(z.object({ id: Id }))
  .output(z.object({ id: z.string() }))
  .handler(async ({ input, context: { tx, member } }) => {
    const [removed] = await tx
      .delete(githubRepos)
      .where(eq(githubRepos.id, input.id))
      .returning({ id: githubRepos.id });

    await liveSignal(tx, member.orgId, 'github');

    return found(removed, 'repository');
  });

export const settingsProcedures = {
  get,
  update,
  disconnect,
  repositories,
  addRepo,
  updateRepo,
  removeRepo,
};
