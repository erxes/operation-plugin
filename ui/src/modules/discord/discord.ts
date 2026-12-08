import type { DiscordEvent, DiscordMention } from '~/lib/types.ts';

export const DEVELOPER_PORTAL_URL = 'https://discord.com/developers/applications';

/** View channels, Send messages, Embed links, Read message history and Send messages in threads. */
const BOT_PERMISSIONS = (1n << 10n) | (1n << 11n) | (1n << 14n) | (1n << 16n) | (1n << 38n);

/** Discord's page that adds the application's bot to a server with the permissions it needs. */
export const inviteUrl = (applicationId: string) => {
  const url = new URL('https://discord.com/oauth2/authorize');

  url.searchParams.set('client_id', applicationId);
  url.searchParams.set('scope', 'bot applications.commands');
  url.searchParams.set('permissions', BOT_PERMISSIONS.toString());

  return url.toString();
};

/** What the bot may do in a server, as the Developer Portal names it: [i18n key, English]. */
export const BOT_PERMISSION_LABELS = [
  ['discord-permission-view', 'View channels'],
  ['discord-permission-send', 'Send messages'],
  ['discord-permission-threads', 'Send messages in threads'],
  ['discord-permission-embed', 'Embed links'],
  ['discord-permission-history', 'Read message history'],
] as const;

/** The events a team channel can post, in the order the sheet lists them. */
export const EVENT_OPTIONS: {
  value: DiscordEvent;
  label: readonly [string, string];
  hint: readonly [string, string];
}[] = [
  {
    value: 'triageCreated',
    label: ['discord-event-triage-created', 'New triage'],
    hint: ['discord-event-triage-created-hint', 'A triage request is added to the team.'],
  },
  {
    value: 'triageAccepted',
    label: ['discord-event-triage-accepted', 'Triage accepted'],
    hint: ['discord-event-triage-accepted-hint', 'A triage request is accepted as a task.'],
  },
  {
    value: 'triageDeclined',
    label: ['discord-event-triage-declined', 'Triage declined'],
    hint: [
      'discord-event-triage-declined-hint',
      'A triage request is declined, with the reason when one is given.',
    ],
  },
  {
    value: 'taskAssigned',
    label: ['discord-event-task-assigned', 'Task assigned'],
    hint: ['discord-event-task-assigned-hint', 'A task gets a new assignee.'],
  },
  {
    value: 'taskCompleted',
    label: ['discord-event-task-completed', 'Task completed'],
    hint: ['discord-event-task-completed-hint', 'A task moves to a completed status.'],
  },
  {
    value: 'taskReopened',
    label: ['discord-event-task-reopened', 'Task reopened'],
    hint: ['discord-event-task-reopened-hint', 'A completed or cancelled task is opened again.'],
  },
  {
    value: 'taskCancelled',
    label: ['discord-event-task-cancelled', 'Task cancelled'],
    hint: ['discord-event-task-cancelled-hint', 'A task moves to a cancelled status.'],
  },
  {
    value: 'taskMoved',
    label: ['discord-event-task-moved', 'Task moved'],
    hint: [
      'discord-event-task-moved-hint',
      'A task moves into or out of this team. The card it leaves turns grey and says where it went.',
    ],
  },
  {
    value: 'pullRequestMerged',
    label: ['discord-event-pr-merged', 'PR merged'],
    hint: [
      'discord-event-pr-merged-hint',
      'A pull request is merged in a GitHub repository linked to this team.',
    ],
  },
];

/** What a new channel posts: every card event; a merged pull request needs a linked repository. */
export const DEFAULT_EVENTS = EVENT_OPTIONS.map((option) => option.value).filter(
  (event) => event !== 'pullRequestMerged',
);

/** Who a channel pings on its mention events, as the sheet offers it. */
export const MENTION_OPTIONS: {
  value: DiscordMention;
  label: readonly [string, string];
  hint: readonly [string, string];
}[] = [
  {
    value: 'none',
    label: ['discord-mention-none', 'Nobody'],
    hint: ['discord-mention-none-hint', 'Messages post without a mention.'],
  },
  {
    value: 'here',
    label: ['discord-mention-here', '@here'],
    hint: ['discord-mention-here-hint', 'Pings the members who are online.'],
  },
  {
    value: 'everyone',
    label: ['discord-mention-everyone', '@everyone'],
    hint: ['discord-mention-everyone-hint', 'Pings every member of the server.'],
  },
];

/** What the account page says when Discord's sign-in came back without an account. */
export const LINK_ERRORS: Record<string, readonly [string, string]> & {
  failed: readonly [string, string];
} = {
  expired: [
    'discord-link-expired',
    'The Discord sign-in expired or was used already. Start again.',
  ],
  cancelled: ['discord-link-cancelled', 'The Discord sign-in was cancelled.'],
  'not-set-up': [
    'discord-link-not-set-up',
    'Discord account linking is not set up yet. Ask an admin to add the Discord client secret.',
  ],
  failed: ['discord-link-failed', 'Discord could not finish the sign-in. Try again.'],
};
