import { PRIORITY_LABELS } from '#/db/columns.ts';
import type { DISCORD_CARD_EVENTS } from '#/db/discord.ts';
import { descriptionMarkdown } from '#/modules/github/markdown.ts';
import type { MessagePayload } from './client.ts';
import { allowedMentions, type ChannelMention } from './mention.ts';
import { cut, disarm, escapeMarkdown } from './text.ts';

// A record's card in a team's channel: an embed that later events edit in place, and the one line
// each event replies with. Text members typed is escaped, so it can't turn into Discord markdown.

export type DiscordEvent = (typeof DISCORD_CARD_EVENTS)[number];

/** Where the record stands, which colours the card; `moved` is a card its team's channel keeps. */
export type CardState = 'triage' | 'open' | 'completed' | 'cancelled' | 'moved';

export const COLORS: Record<CardState | 'pullRequest', number> = {
  triage: 0xf5_9e_0b,
  open: 0x3b_82_f6,
  completed: 0x10_b9_81,
  cancelled: 0xef_44_44,
  moved: 0x6b_72_80,
  pullRequest: 0x8b_5c_f6,
};

const EMOJI: Record<DiscordEvent, string> = {
  triageCreated: '📥',
  triageAccepted: '✅',
  triageDeclined: '⛔',
  taskAssigned: '👤',
  taskCompleted: '🎉',
  taskMoved: '↪️',
  taskReopened: '🔄',
  taskCancelled: '🚫',
};

/** Discord's limits on an embed's parts and a message's text. */
export const LIMITS = {
  title: 256,
  preview: 300,
  description: 4096,
  field: 1024,
  footer: 2048,
  content: 2000,
};

export type CardRecord = {
  kind: 'task' | 'triage';
  /** `ENG-12` for a task, `Request #4` for a triage request. */
  label: string;
  name: string;
  description: string | null;
  priority: number;
  teamName: string;
  statusName: string;
  state: CardState;
  /** A task's assignee's name; null while unassigned or on a request. */
  assigneeName: string | null;
  targetDate: Date | null;
  customerName: string | null;
  companyName: string | null;
  declineReason: string | null;
  /** The team a task moved to, on the card the team it left keeps. */
  movedTo?: string | null;
  /** The record in erxes. */
  link: string;
  github: { number: number; url: string } | null;
};

/** What happened: the event, who did it, and the assignee or reason it names. */
export type Activity = {
  event: DiscordEvent;
  actorName: string;
  assigneeName: string | null;
  reason: string | null;
  /** The assignee's Discord user id, when they linked an account that is in the server: the reply mentions them. */
  assigneeMention?: string | null;
  /** The account page, when the assignee linked no Discord account and members can link one. */
  linkAccountUrl?: string | null;
  /** The teams a task moved between, for `taskMoved`. */
  teams?: { from: string; to: string } | null;
  /** The channel's own `@here` or `@everyone` for this event. */
  channelMention?: ChannelMention | null;
};

export const field = (name: string, value: string, inline = true) => ({
  name,
  value: cut(value, LIMITS.field),
  inline,
});

/** `<t:…:D> · <t:…:R>`: Discord shows the date, and how far off it is, in each reader's zone. */
const discordDate = (date: Date) => {
  const seconds = Math.floor(date.getTime() / 1000);

  return `<t:${seconds}:D> · <t:${seconds}:R>`;
};

/**
 * The activity in words; `strong` marks the names in the reply, not in the footer, and `assignee`
 * is how the reply names the assignee.
 */
const describeActivity = (
  activity: Activity,
  strong: (name: string) => string,
  assignee = strong(activity.assigneeName ?? 'someone'),
) => {
  const actor = strong(activity.actorName);

  switch (activity.event) {
    case 'triageCreated':
      return `New request from ${actor}`;
    case 'triageAccepted':
      return `${actor} accepted the request as a task`;
    case 'triageDeclined':
      return `${actor} declined the request`;
    case 'taskAssigned':
      return `${actor} assigned the task to ${assignee}`;
    case 'taskCompleted':
      return `${actor} completed the task`;
    case 'taskMoved':
      return `${actor} moved the task from ${strong(activity.teams?.from ?? 'another team')} to ${strong(activity.teams?.to ?? 'another team')}`;
    case 'taskReopened':
      return `${actor} reopened the task`;
    case 'taskCancelled':
      return `${actor} cancelled the task`;
  }
};

const fieldsOf = (record: CardRecord) => {
  const isTask = record.kind === 'task';
  const open = record.state === 'open';

  return [
    field('Status', escapeMarkdown(record.statusName)),
    field('Priority', PRIORITY_LABELS[record.priority] ?? PRIORITY_LABELS[0]),
    ...(record.movedTo ? [field('Moved to', escapeMarkdown(record.movedTo))] : []),
    ...(isTask && (record.assigneeName || open)
      ? [
          field(
            'Assignee',
            record.assigneeName ? escapeMarkdown(record.assigneeName) : 'Unassigned',
          ),
        ]
      : []),
    ...(isTask && open && record.targetDate ? [field('Due', discordDate(record.targetDate))] : []),
    ...(record.customerName ? [field('Customer', escapeMarkdown(record.customerName))] : []),
    ...(record.companyName ? [field('Company', escapeMarkdown(record.companyName))] : []),
    ...(record.declineReason
      ? [field('Reason', `> ${escapeMarkdown(record.declineReason)}`, false)]
      : []),
  ];
};

export const linkButton = (label: string, url: string) => ({ type: 2, style: 5, label, url });

const strong = (name: string) => `**${escapeMarkdown(name)}**`;

/** The activity's words with every `@` in members' text disarmed, for a reply that pings a channel. */
const disarmed = (activity: Activity): Activity => ({
  ...activity,
  actorName: disarm(activity.actorName),
  assigneeName: activity.assigneeName && disarm(activity.assigneeName),
  reason: activity.reason && disarm(activity.reason),
  teams: activity.teams && { from: disarm(activity.teams.from), to: disarm(activity.teams.to) },
});

/**
 * The reply's line, and the reason a decline gives. A linked assignee in the server is mentioned,
 * and only they are pinged; one with no linked account hears how to link it. The channel's own
 * mention starts the line.
 */
const replyOf = (given: Activity): MessagePayload => {
  const channel = given.channelMention ?? null;
  const activity = channel ? disarmed(given) : given;
  const reason = activity.event === 'triageDeclined' ? activity.reason?.trim() : '';
  const mention = activity.event === 'taskAssigned' ? activity.assigneeMention : null;
  const prompt = activity.event === 'taskAssigned' && !mention ? activity.linkAccountUrl : null;

  const lines = [
    `${channel ? `@${channel} ` : ''}${EMOJI[activity.event]} ${describeActivity(activity, strong, mention ? `<@${mention}>` : undefined)}`,
    ...(reason ? [`> ${escapeMarkdown(reason)}`] : []),
    ...(prompt
      ? [
          `${escapeMarkdown(activity.assigneeName ?? 'The assignee')} has not linked a Discord account yet, so Discord can't mention them.`,
        ]
      : []),
  ];

  return {
    content: cut(lines.join('\n'), LIMITS.content),
    ...(mention || channel
      ? { allowed_mentions: allowedMentions(channel, mention ? [mention] : []) }
      : {}),
    ...(prompt
      ? { components: [{ type: 1, components: [linkButton('Link Discord account', prompt)] }] }
      : {}),
  };
};

/** The card for the record as it stands, and the reply line for `activity`. */
export const buildCard = (
  record: CardRecord,
  activity: Activity,
): { card: MessagePayload; reply: MessagePayload } => {
  const preview = cut(descriptionMarkdown(record.description), LIMITS.preview);

  const buttons = [
    linkButton('Open in erxes', record.link),
    ...(record.github ? [linkButton(`GitHub #${record.github.number}`, record.github.url)] : []),
  ];

  const card = {
    embeds: [
      {
        author: { name: cut(`${record.teamName} · erxes Operation`, LIMITS.title) },
        title: cut(`${record.label} · ${record.name}`, LIMITS.title),
        url: record.link,
        ...(preview ? { description: preview } : {}),
        color: COLORS[record.state],
        fields: fieldsOf(record),
        footer: {
          text: cut(
            describeActivity(activity, (name) => name),
            LIMITS.footer,
          ),
        },
        timestamp: new Date().toISOString(),
      },
    ],
    components: [{ type: 1, components: buttons }],
  };

  return { card, reply: replyOf(activity) };
};

/** What "Send test" posts: the channel works. */
export const testMessage = (teamName: string, channelName: string): MessagePayload => ({
  embeds: [
    {
      title: 'erxes Operation is connected',
      description: `Triage and task updates for ${escapeMarkdown(teamName)} will be posted in #${escapeMarkdown(channelName)}.`,
      color: COLORS.open,
      timestamp: new Date().toISOString(),
    },
  ],
});
