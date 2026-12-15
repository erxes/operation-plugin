import { z } from 'zod';
import { config } from '#/config.ts';
import {
  authorize,
  type FakeDiscordUser,
  type OAuthStore,
  oauthAnswer,
  oauthStore,
} from './discordOAuth.ts';
import { type AppStore, appAnswer, appStore, commandControls, verifyKeyOf } from './discordApps.ts';
import { onFetch } from './session.ts';

// A stand-in for Discord's REST API, answering the calls Operation makes as the bot. Tests read
// the messages to see what Operation posted, and `fail` makes Discord refuse one call.

export const BOT_TOKEN = 'bot-token';
export const OTHER_BOT_TOKEN = 'other-bot-token';

/** The server the bot is in, and its channels: two text channels and a voice one. */
export const GUILD = { id: '111', name: 'Acme', icon: 'abc' };

const CHANNELS = [
  { id: '201', name: 'general', type: 0, position: 1 },
  { id: '202', name: 'updates', type: 0, position: 0 },
  { id: '203', name: 'Voice', type: 2, position: 2 },
];

const BOTS: Record<
  string,
  { user: { id: string; username: string }; app: { id: string; name: string; verify_key: string } }
> = {
  [BOT_TOKEN]: {
    user: { id: '8001', username: 'operation-bot' },
    app: { id: '9001', name: 'Operation', verify_key: verifyKeyOf('9001') },
  },
  [OTHER_BOT_TOKEN]: {
    user: { id: '8002', username: 'other-bot' },
    app: { id: '9002', name: 'Other', verify_key: verifyKeyOf('9002') },
  },
};

type Body = Record<string, unknown>;

type FakeMessage = { id: string; channelId: string; body: Body };

/** A test's own answer to one call; undefined lets the fake answer as usual. */
type Answer = () => Promise<Response | undefined>;

type Intercept = { method: string; path: RegExp; answer: Answer };

/** What the fake Discord holds. */
type Store = {
  guilds: { id: string; name: string; icon: string }[];
  /** The channels of `GUILD`. */
  channels: { id: string; name: string; type: number; position: number }[];
  messages: Map<string, FakeMessage>;
  /** The message each nonce posted: a repeat gets it back. */
  nonces: Map<string, string>;
  intercepts: Intercept[];
  next: number;
  /** The Discord accounts in `GUILD`, by id. */
  members: Map<string, FakeDiscordUser>;
  oauth: OAuthStore;
  apps: AppStore;
};

type Request_ = { method: string; path: string; query: URLSearchParams; body: Body };

const json = (body: unknown, status = 200) => Response.json(body, { status });

const BodySchema = z.record(z.string(), z.unknown());

/** Like Discord, the fake reads a body only when the request says it is JSON. */
const bodyOf = async (request: Request) => {
  const text = await request.text();
  const isJson = request.headers.get('content-type') === 'application/json';

  return text && isJson ? BodySchema.parse(JSON.parse(text)) : {};
};

const invalidForm = () => json({ message: 'Invalid Form Body', code: 50_035 }, 400);

/** A nonce Discord takes: a string of 25 characters at most, or a whole number. */
const Nonce = z.union([z.string().max(25), z.number().int()]).optional();

const SHOWN = ['content', 'embeds', 'components'];

/** Discord ids sort as numbers: the longer one is bigger. */
const byId = (a: { id: string }, b: { id: string }) =>
  a.id.length - b.id.length || a.id.localeCompare(b.id);

const guildPage = (store: Store, query: URLSearchParams) => {
  const after = { id: query.get('after') ?? '0' };

  return json(
    store.guilds
      .toSorted(byId)
      .filter((guild) => byId(guild, after) > 0)
      .slice(0, Number(query.get('limit') ?? 200)),
  );
};

/**
 * Posts a message. As on Discord, a nonce must be valid, and only `enforce_nonce` makes a repeat
 * get the first message back.
 */
const post = (store: Store, channelId: string, body: Body) => {
  if (!SHOWN.some((key) => key in body)) {
    return json({ message: 'Cannot send an empty message', code: 50_006 }, 400);
  }

  const parsed = Nonce.safeParse(body.nonce);

  if (!parsed.success) return invalidForm();

  const nonce = body.enforce_nonce === true && parsed.data !== undefined ? String(parsed.data) : '';
  const known = store.nonces.get(nonce);

  if (known) return json(store.messages.get(known));

  store.next += 1;

  const message = { id: String(store.next), channelId, body };

  store.messages.set(message.id, message);

  if (nonce) store.nonces.set(nonce, message.id);

  return json(message);
};

const changeMessage = (store: Store, method: string, messageId: string, body: Body) => {
  const message = store.messages.get(messageId);

  if (!message) return json({ message: 'Unknown Message', code: 10_008 }, 404);

  if (method === 'DELETE') {
    store.messages.delete(messageId);

    return new Response(null, { status: 204 });
  }

  message.body = body;

  return json(message);
};

const route = (store: Store, { method, path, query, body }: Request_) => {
  const guild = /^\/guilds\/(\d+)$/.exec(path)?.[1];
  const created = /^\/channels\/(\d+)\/messages$/.exec(path)?.[1];
  const one = /^\/channels\/\d+\/messages\/(\d+)$/.exec(path)?.[1];

  if (method === 'GET' && guild) {
    const found = store.guilds.find((each) => each.id === guild);

    return found ? json(found) : json({ message: 'Unknown Guild', code: 10_004 }, 404);
  }

  if (method === 'GET' && /^\/guilds\/\d+\/channels$/.test(path)) return json(store.channels);

  const member = /^\/guilds\/\d+\/members\/(\d+)$/.exec(path)?.[1];

  if (method === 'GET' && member) {
    const user = store.members.get(member);

    return user ? json({ user }) : json({ message: 'Unknown Member', code: 10_007 }, 404);
  }

  if (method === 'GET' && path === '/users/@me/guilds') return guildPage(store, query);

  if (method === 'POST' && created) return post(store, created, body);

  if (one) return changeMessage(store, method, one, body);

  return json({ message: `No fake for ${method} ${path}` }, 501);
};

/** The answer `intercept` asked for, used once. */
const intercepted = (store: Store, method: string, path: string) => {
  const index = store.intercepts.findIndex(
    (each) => each.method === method && each.path.test(path),
  );

  if (index === -1) return undefined;

  const [intercept] = store.intercepts.splice(index, 1);

  return intercept?.answer();
};

export const fakeDiscord = () => {
  const store: Store = {
    guilds: [GUILD],
    channels: [...CHANNELS],
    messages: new Map(),
    nonces: new Map(),
    intercepts: [],
    next: 5000,
    members: new Map(),
    oauth: oauthStore(),
    apps: appStore(),
  };

  onFetch(async (request) => {
    if (!request.url.startsWith(config.discordApiUrl)) return undefined;

    const url = new URL(request.url);
    const path = url.pathname.slice(new URL(config.discordApiUrl).pathname.length);
    const answered = await intercepted(store, request.method, path);

    if (answered) return answered;

    const oauth = await oauthAnswer(store.oauth, request, path);

    if (oauth) return oauth;

    const bot = BOTS[(request.headers.get('authorization') ?? '').replace(/^Bot /, '')];

    if (!bot) return json({ message: '401: Unauthorized', code: 0 }, 401);

    if (path === '/users/@me') return json(bot.user);

    const call = { method: request.method, path, body: await bodyOf(request) };

    return (
      appAnswer(store.apps, bot.app, call) ?? route(store, { ...call, query: url.searchParams })
    );
  });

  return {
    /** The messages in `channelId`, oldest first. */
    messagesIn: (channelId: string) =>
      [...store.messages.values()].filter((message) => message.channelId === channelId),
    message: (id: string) => store.messages.get(id),
    /** The next `method` call to a path matching `path` answers `status` with Discord's `code`. */
    fail: (method: string, path: RegExp, status: number, code = 0) => {
      store.intercepts.push({
        method,
        path,
        answer: () => Promise.resolve(json({ message: 'Refused', code }, status)),
      });
    },
    /**
     * The next `method` call to a path matching `path` runs `answer` first: its response, or the
     * usual one when it returns none.
     */
    intercept: (method: string, path: RegExp, answer: Answer) => {
      store.intercepts.push({ method, path, answer });
    },
    /** `count` more servers the bot is in, for paging. */
    addGuilds: (count: number) => {
      store.guilds.push(
        ...Array.from({ length: count }, (_, index) => ({
          id: String(100_000 + index),
          name: `Server ${index}`,
          icon: '',
        })),
      );
    },
    /** A text channel `id` named `name` in the server. */
    addChannel: (id: string, name: string) => {
      store.channels.push({ id, name, type: 0, position: store.channels.length });
    },
    /** The bot is removed from `GUILD`. */
    leave: () => {
      store.guilds = store.guilds.filter((each) => each.id !== GUILD.id);
    },
    /** The bot is added to `GUILD` again. */
    rejoin: () => {
      store.guilds = [GUILD, ...store.guilds.filter((each) => each.id !== GUILD.id)];
    },
    /** `user` joins the server. */
    join: (user: FakeDiscordUser) => {
      store.members.set(user.id, user);
    },
    /** A member's browser on Discord's sign-in page (`discordOAuth.ts`'s `authorize`). */
    authorize: (url: string, user: FakeDiscordUser | 'cancel') => authorize(store.oauth, url, user),
    /** The OAuth tokens Operation revoked. */
    revoked: () => store.oauth.revoked,
    /** The application's Interactions Endpoint URL. */
    endpointOf: (applicationId: string) => store.apps.endpoints.get(applicationId) ?? null,
    setEndpoint: (applicationId: string, url: string | null) => {
      store.apps.endpoints.set(applicationId, url);
    },
    ...commandControls(store.apps, GUILD.id),
    /** Discord posts an interaction's visible answer in the channel: its `@original`. */
    respond: async (interactionToken: string, channelId: string, body: Body) => {
      const posted = await post(store, channelId, body).json();
      const { id } = z.object({ id: z.string() }).parse(posted);

      store.apps.originals.set(interactionToken, id);

      return id;
    },
  };
};
