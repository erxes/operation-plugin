import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  foreignKey,
  index,
  integer,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { date, id, timestamps } from './columns.ts';
import { tasks, teams, triages } from './schema.ts';
import { table } from './table.ts';

// GitHub. Each organisation makes its own private GitHub App from Operation's manifest, so its
// webhooks come to its own address with its own secret, and nothing is set up on the server.

/** The organisation's GitHub App, made when it connected: one per organisation. */
export const githubApps = table('github_apps', {
  orgId: text().primaryKey(),
  appId: bigint({ mode: 'number' }).notNull(),
  slug: text().notNull(),
  name: text().notNull(),
  ownerLogin: text().notNull(),
  ownerAvatarUrl: text(),
  htmlUrl: text().notNull(),
  /** Its private key and webhook secret, encrypted (`modules/github/secrets.ts`). */
  secrets: text().notNull(),
  /** Where the organisation opens erxes: GitHub sends members back there, and issues link to it. */
  webOrigin: text().notNull(),
  /** Pull requests move the tasks they name: to started when opened, to completed when merged. */
  movePullRequests: boolean().notNull().default(true),
  /** The last webhook GitHub delivered, shown as the connection's health. */
  lastEventAt: date(),
  createdBy: text(),
  ...timestamps,
});

/** Accounts the app is installed on: a GitHub user or organisation, and the repositories it chose. */
export const githubInstallations = table(
  'github_installations',
  {
    orgId: text().notNull(),
    installationId: bigint({ mode: 'number' }).notNull(),
    accountLogin: text().notNull(),
    accountAvatarUrl: text(),
    /** `all` repositories of the account, or the `selected` ones. */
    repositorySelection: text().notNull(),
    suspendedAt: date(),
    ...timestamps,
  },
  (t) => [
    primaryKey({
      name: 'operation_github_installations_pkey',
      columns: [t.orgId, t.installationId],
    }),
    foreignKey({
      name: 'operation_github_installations_app_fkey',
      columns: [t.orgId],
      foreignColumns: [githubApps.orgId],
    }).onDelete('cascade'),
  ],
);

/**
 * A repository a team works in. New issues there come to the team (`importIssues`); with
 * `createIssues`, the team's new tasks open issues there, so a team has at most one such.
 */
export const githubRepos = table(
  'github_repos',
  {
    id: id(),
    orgId: text().notNull(),
    teamId: text().notNull(),
    installationId: bigint({ mode: 'number' }).notNull(),
    repoId: bigint({ mode: 'number' }).notNull(),
    fullName: text().notNull(),
    private: boolean().notNull(),
    importIssues: boolean().notNull().default(true),
    createIssues: boolean().notNull().default(false),
    ...timestamps,
  },
  (t) => [
    unique('operation_github_repos_org_id_key').on(t.orgId, t.id),
    uniqueIndex('operation_github_repos_repo_key').on(t.orgId, t.repoId),
    uniqueIndex('operation_github_repos_creates_key')
      .on(t.orgId, t.teamId)
      .where(sql`${t.createIssues}`),
    foreignKey({
      name: 'operation_github_repos_team_fkey',
      columns: [t.orgId, t.teamId],
      foreignColumns: [teams.orgId, teams.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'operation_github_repos_installation_fkey',
      columns: [t.orgId, t.installationId],
      foreignColumns: [githubInstallations.orgId, githubInstallations.installationId],
    }).onDelete('cascade'),
  ],
);

/** What a GitHub link is: an issue or a pull request. */
export const GITHUB_KINDS = ['issue', 'pull'] as const;

/** An issue's or pull request's state; `merged` is a pull request's only. */
export const GITHUB_STATES = ['open', 'closed', 'merged'] as const;

/**
 * An issue or pull request on a task or triage request. An issue belongs to one record; a pull
 * request names any number of tasks. The record's issue state follows the task both ways.
 */
export const githubLinks = table(
  'github_links',
  {
    id: id(),
    orgId: text().notNull(),
    taskId: text(),
    triageId: text(),
    kind: text({ enum: GITHUB_KINDS }).notNull(),
    /** The installation that reaches the repository; removing it keeps the link, frozen. */
    installationId: bigint({ mode: 'number' }).notNull(),
    repoId: bigint({ mode: 'number' }).notNull(),
    repoFullName: text().notNull(),
    number: integer().notNull(),
    url: text().notNull(),
    title: text().notNull(),
    state: text({ enum: GITHUB_STATES }).notNull(),
    /** Why a closed issue closed: `completed`, `not_planned` or `duplicate`. */
    stateReason: text(),
    draft: boolean().notNull().default(false),
    authorLogin: text(),
    authorAvatarUrl: text(),
    /** A pull request's branch. */
    branch: text(),
    /** A pull request's latest review verdict: `approved` or `changes_requested`. */
    review: text(),
    /** A pull request that closes the task: merging it completes the task. */
    closes: boolean().notNull().default(false),
    /** Linked by a member, not by the task's key in the pull request: edits never drop it. */
    manual: boolean().notNull().default(false),
    /** GitHub's own time for this state: an older delivery never overwrites a newer one. */
    githubUpdatedAt: timestamp({ withTimezone: true, precision: 3 }).notNull(),
    ...timestamps,
  },
  (t) => [
    foreignKey({
      name: 'operation_github_links_task_fkey',
      columns: [t.orgId, t.taskId],
      foreignColumns: [tasks.orgId, tasks.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'operation_github_links_triage_fkey',
      columns: [t.orgId, t.triageId],
      foreignColumns: [triages.orgId, triages.id],
    }).onDelete('cascade'),
    check('operation_github_links_one_record', sql`num_nonnulls(${t.taskId}, ${t.triageId}) = 1`),
    uniqueIndex('operation_github_links_issue_key')
      .on(t.orgId, t.repoId, t.number)
      .where(sql`${t.kind} = 'issue'`),
    // A record has one issue, however many members or jobs open one at once.
    uniqueIndex('operation_github_links_task_issue_key')
      .on(t.orgId, t.taskId)
      .where(sql`${t.kind} = 'issue' and ${t.taskId} is not null`),
    uniqueIndex('operation_github_links_triage_issue_key')
      .on(t.orgId, t.triageId)
      .where(sql`${t.kind} = 'issue' and ${t.triageId} is not null`),
    uniqueIndex('operation_github_links_pull_key')
      .on(t.orgId, t.repoId, t.number, t.taskId)
      .where(sql`${t.kind} = 'pull'`),
    index('operation_github_links_task_idx').on(t.orgId, t.taskId),
    index('operation_github_links_triage_idx').on(t.orgId, t.triageId),
  ],
);

/** A connect a member started: GitHub hands `id` back with the new app, once, within an hour. */
export const githubSetups = table('github_setups', {
  id: text().primaryKey(),
  orgId: text().notNull(),
  webOrigin: text().notNull(),
  createdBy: text().notNull(),
  expiresAt: timestamp({ withTimezone: true, precision: 3 }).notNull(),
  createdAt: timestamp({ withTimezone: true, precision: 3 }).notNull().defaultNow(),
});

/**
 * The newest state of each pull request Operation applied: an older delivery is dropped even when
 * the pull request no longer names any task, so it has no link to compare with.
 */
export const githubPulls = table(
  'github_pulls',
  {
    orgId: text().notNull(),
    repoId: bigint({ mode: 'number' }).notNull(),
    number: integer().notNull(),
    githubUpdatedAt: timestamp({ withTimezone: true, precision: 3 }).notNull(),
    /** When Operation first saw it merged: a redelivered merge announces nothing again. */
    mergedAt: date(),
  },
  (t) => [
    primaryKey({ name: 'operation_github_pulls_pkey', columns: [t.orgId, t.repoId, t.number] }),
    foreignKey({
      name: 'operation_github_pulls_app_fkey',
      columns: [t.orgId],
      foreignColumns: [githubApps.orgId],
    }).onDelete('cascade'),
  ],
);
