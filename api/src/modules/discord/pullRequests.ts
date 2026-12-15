import { enqueueJob } from '@erxes/plugin-sdk';
import { and, arrayContains, eq } from 'drizzle-orm';
import { z } from 'zod';
import { JOBS } from '#/jobNames.ts';
import { type Tx, withOrg } from '#/db/client.ts';
import { discordChannels, discordConnections, discordMessages } from '#/db/discord.ts';
import { teams } from '#/db/schema.ts';
import { inOrder } from '#/lib/sequence.ts';
import type { PullEvent } from '#/modules/github/payloads.ts';
import { COLORS, field, LIMITS, linkButton } from './card.ts';
import { CardBusy, postCard } from './cards.ts';
import { isRetryable, type MessagePayload } from './client.ts';
import { allowedMentions, type ChannelMention, channelMentionOf } from './mention.ts';
import { markSent, readToken, recordFailure } from './store.ts';
import { cut, disarm, escapeMarkdown } from './text.ts';

// A pull request merged in a repository a team works in: a one-off purple message in each of the
// team's channels that post `pullRequestMerged`. Nothing edits it later.

/** What the message shows of the pull request, as the webhook had it. */
const PullRequest = z.object({
  repoId: z.number(),
  number: z.number(),
  title: z.string(),
  body: z.string(),
  url: z.string(),
  repoName: z.string(),
  authorLogin: z.string().nullable(),
  authorUrl: z.string().nullable(),
  mergedByLogin: z.string().nullable(),
  headRef: z.string(),
  baseRef: z.string().nullable(),
  mergedAt: z.string(),
});

type PullRequest = z.infer<typeof PullRequest>;

/** A `discord.pull_request` job's payload: the channel and the pull request. */
const PullMerged = z.object({ channelConfigId: z.string(), pullRequest: PullRequest });

/** The message's row: one per pull request and channel. */
const keyOf = (pull: PullRequest) => `pull:${pull.repoId}#${pull.number}`;

/** Queues the merge for the team's channels that post it, in the webhook job's transaction. */
export const queuePullMerged = async (
  tx: Tx,
  orgId: string,
  teamId: string,
  event: PullEvent,
  mergedAt: string,
) => {
  const configs = await tx
    .select({ id: discordChannels.id })
    .from(discordChannels)
    .where(
      and(
        eq(discordChannels.teamId, teamId),
        eq(discordChannels.isActive, true),
        arrayContains(discordChannels.events, ['pullRequestMerged']),
      ),
    );

  if (configs.length === 0) return;

  const pr = event.pull_request;

  const pullRequest: PullRequest = {
    repoId: event.repository.id,
    number: pr.number,
    title: pr.title,
    body: pr.body ?? '',
    url: pr.html_url,
    repoName: event.repository.full_name,
    authorLogin: pr.user?.login ?? null,
    authorUrl: pr.user?.html_url ?? null,
    mergedByLogin: pr.merged_by?.login ?? null,
    headRef: pr.head.ref,
    baseRef: pr.base?.ref ?? null,
    mergedAt,
  };

  await inOrder(configs, (config) =>
    enqueueJob(tx, {
      orgId,
      name: JOBS.discordPullRequest,
      payload: { channelConfigId: config.id, pullRequest } satisfies z.infer<typeof PullMerged>,
      dedupeKey: `${config.id}:${keyOf(pullRequest)}`,
    }),
  );
};

/** HTML comments go; an unclosed one takes the rest with it. */
const withoutComments = (text: string) => {
  const [first = '', ...rest] = text.split('<!--');

  return (
    first +
    rest
      .map((part) => {
        const end = part.indexOf('-->');

        return end === -1 ? '' : part.slice(end + 3);
      })
      .join('')
  );
};

/** The body as Discord shows it: no comments, images as links, no runs of blank lines. */
const bodyOf = (body: string) =>
  withoutComments(body.replaceAll(/\r\n?/g, '\n'))
    .replaceAll(/<img\b[^>]*>/gi, (tag) => {
      const source = /\bsrc=["']([^"']+)["']/i.exec(tag)?.[1];

      return source ? `[image](${source})` : '';
    })
    .replaceAll(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_image, alt: string, url: string) => {
      return `[${alt.trim() || 'image'}](${url})`;
    })
    .replaceAll(/\n{3,}/g, '\n\n')
    .trim();

const authorOf = (pull: PullRequest) => {
  if (!pull.authorLogin) return '';

  const name = escapeMarkdown(pull.authorLogin);

  return pull.authorUrl ? `[${name}](${pull.authorUrl})` : name;
};

/** The merged pull request's message, with the channel's mention when it has one. */
export const pullRequestMessage = (
  pull: PullRequest,
  teamName: string,
  mention: ChannelMention | null,
): MessagePayload => {
  const mergedBy = pull.mergedByLogin ?? pull.authorLogin;

  const fields = [
    ['Repository', escapeMarkdown(pull.repoName)],
    ['Branch', pull.baseRef ? `\`${pull.headRef}\` → \`${pull.baseRef}\`` : ''],
    ['Author', authorOf(pull)],
  ].flatMap(([name = '', value = '']) => (value ? [field(name, value)] : []));

  return {
    ...(mention && {
      content: cut(
        `@${mention} 🔀 PR #${pull.number} merged in ${escapeMarkdown(disarm(pull.repoName))}`,
        LIMITS.content,
      ),
    }),
    embeds: [
      {
        author: { name: cut(`${teamName} · erxes Operation`, LIMITS.title) },
        title: cut(`PR #${pull.number} · ${pull.title}`, LIMITS.title),
        url: pull.url,
        description: cut(bodyOf(pull.body) || '*No description provided.*', LIMITS.description),
        color: COLORS.pullRequest,
        fields,
        footer: {
          text: cut(
            mergedBy ? `🔀 ${mergedBy} merged the pull request` : '🔀 Pull request merged',
            LIMITS.footer,
          ),
        },
        timestamp: pull.mergedAt,
      },
    ],
    components: [{ type: 1, components: [linkButton(`GitHub PR #${pull.number}`, pull.url)] }],
    allowed_mentions: allowedMentions(mention),
  };
};

/** The channel, its connection and team, or null when there is nothing to post. */
const load = (orgId: string, job: z.infer<typeof PullMerged>) =>
  withOrg(orgId, async (tx) => {
    const [row] = await tx
      .select({ channel: discordChannels, connection: discordConnections, teamName: teams.name })
      .from(discordChannels)
      .innerJoin(discordConnections, eq(discordConnections.id, discordChannels.connectionId))
      .innerJoin(teams, eq(teams.id, discordChannels.teamId))
      .where(eq(discordChannels.id, job.channelConfigId));

    if (
      !row?.channel.isActive ||
      !row.channel.events.includes('pullRequestMerged') ||
      row.connection.status !== 'active'
    ) {
      return null;
    }

    const [posted] = await tx
      .select({ messageId: discordMessages.messageId })
      .from(discordMessages)
      .where(
        and(
          eq(discordMessages.recordId, keyOf(job.pullRequest)),
          eq(discordMessages.channelId, row.channel.channelId),
        ),
      );

    return posted?.messageId ? null : row;
  });

/** Runs one `discord.pull_request` job for `orgId`; throws to have core retry it. */
export const postMergedPull = async (orgId: string, jobId: string, payload: unknown) => {
  const job = PullMerged.parse(payload);
  const loaded = await load(orgId, job);

  if (!loaded) return;

  const { channel, connection } = loaded;
  const token = await readToken(orgId, connection.botTokenSecretId);

  try {
    await postCard(
      {
        orgId,
        jobId,
        token,
        recordId: keyOf(job.pullRequest),
        channelId: channel.channelId,
        configId: channel.id,
        audience: 'pull',
      },
      pullRequestMessage(
        job.pullRequest,
        loaded.teamName,
        channelMentionOf(channel, 'pullRequestMerged'),
      ),
    );
  } catch (error) {
    if (error instanceof CardBusy) throw error;

    await recordFailure(orgId, { connectionId: connection.id, channelConfigId: channel.id }, error);

    if (isRetryable(error)) throw error;

    return;
  }

  await markSent(orgId, channel.id);
};
