import { z } from 'zod';

// The parts of GitHub's webhooks Operation reads. The webhook route parses a delivery into one of
// these and queues it; the job parses it again, since it comes back from core's queue.

const Person = z.object({
  login: z.string(),
  avatar_url: z.string().nullish(),
  html_url: z.string().nullish(),
});

const Repository = z.object({ id: z.number(), full_name: z.string() });

const Sender = z.object({ login: z.string(), type: z.string() });

const Installation = z.object({
  id: z.number(),
  account: Person.nullish(),
  repository_selection: z.string(),
});

const Issue = z.object({
  number: z.number(),
  title: z.string(),
  html_url: z.string(),
  state: z.enum(['open', 'closed']),
  state_reason: z.string().nullish(),
  updated_at: z.string(),
  user: Person.nullish(),
  /** The app that opened or changed it: Operation's own, for issues it opened. */
  performed_via_github_app: z.object({ id: z.number() }).nullish(),
});

const PullRequest = z.object({
  number: z.number(),
  title: z.string(),
  body: z.string().nullish(),
  html_url: z.string(),
  state: z.enum(['open', 'closed']),
  draft: z.boolean().default(false),
  merged_at: z.string().nullish(),
  updated_at: z.string(),
  user: Person.nullish(),
  /** Who merged it, once merged. */
  merged_by: Person.nullish(),
  head: z.object({ ref: z.string() }),
  base: z.object({ ref: z.string() }).nullish(),
});

const Delivered = <E extends string, T extends z.ZodType>(event: E, data: T) =>
  z.object({ event: z.literal(event), installationId: z.number(), data });

/** A delivery Operation acts on, as the webhook route queues it. */
export const GitHubEvent = z.discriminatedUnion('event', [
  Delivered('installation', z.object({ action: z.string(), installation: Installation })),
  Delivered(
    'installation_repositories',
    z.object({
      action: z.string(),
      repositories_removed: z.array(z.object({ id: z.number() })).default([]),
    }),
  ),
  Delivered(
    'issues',
    z.object({ action: z.string(), issue: Issue, repository: Repository, sender: Sender }),
  ),
  Delivered(
    'pull_request',
    z.object({
      action: z.string(),
      pull_request: PullRequest,
      repository: Repository,
      sender: Sender,
    }),
  ),
  Delivered(
    'pull_request_review',
    z.object({
      action: z.string(),
      review: z.object({ state: z.string() }),
      pull_request: z.object({ number: z.number() }),
      repository: Repository,
    }),
  ),
]);

export type GitHubEvent = z.infer<typeof GitHubEvent>;

export type IssuesEvent = Extract<GitHubEvent, { event: 'issues' }>['data'];

export type PullEvent = Extract<GitHubEvent, { event: 'pull_request' }>['data'];

export type ReviewEvent = Extract<GitHubEvent, { event: 'pull_request_review' }>['data'];

export type InstallationData = z.infer<typeof Installation>;

const Envelope = z.object({ installation: z.object({ id: z.number() }) });

/** The delivery as a `GitHubEvent`, or null for one Operation doesn't act on (a ping). */
export const parseDelivery = (event: string, body: unknown): GitHubEvent | null => {
  const envelope = Envelope.safeParse(body);

  if (!envelope.success) return null;

  const parsed = GitHubEvent.safeParse({
    event,
    installationId: envelope.data.installation.id,
    data: body,
  });

  return parsed.success ? parsed.data : null;
};
