import { generateKeyPairSync, type KeyObject, sign } from 'node:crypto';
import { z } from 'zod';

// The fake Discord's applications: each signs interactions with its own Ed25519 key, keeps an
// Interactions Endpoint URL and its slash commands per server, and knows the message each
// interaction's answer posted (`@original`).

type Key = { verifyKey: string; privateKey: KeyObject };

const keyPair = (): Key => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const x = publicKey.export({ format: 'jwk' }).x ?? '';

  return { verifyKey: Buffer.from(x, 'base64url').toString('hex'), privateKey };
};

/** The fake bots' applications' keys, by application id. */
const KEYS = new Map<string, Key>([
  ['9001', keyPair()],
  ['9002', keyPair()],
]);

/** The application's public key, as Discord's `verify_key` gives it. */
export const verifyKeyOf = (applicationId: string) => KEYS.get(applicationId)?.verifyKey ?? '';

/** What Discord sends as `X-Signature-Ed25519` for `body` at `timestamp`. */
export const signInteraction = (applicationId: string, timestamp: string, body: string) => {
  const key = KEYS.get(applicationId);

  if (!key) throw new Error(`no key for application ${applicationId}`);

  return sign(null, Buffer.from(`${timestamp}${body}`), key.privateKey).toString('hex');
};

type Command = { id: string; name: string };

export type AppStore = {
  endpoints: Map<string, string | null>;
  /** By `commandsKey`: `<application>:<guild>`, or `<application>:global`. */
  commands: Map<string, Command[]>;
  /** The message each interaction token's answer posted. */
  originals: Map<string, string>;
  next: number;
};

export const appStore = (): AppStore => ({
  endpoints: new Map(),
  commands: new Map(),
  originals: new Map(),
  next: 7_000_000,
});

const json = (body: unknown, status = 200) => Response.json(body, { status });

const Patch = z.object({ interactions_endpoint_url: z.string().nullable() });

const NewCommand = z.object({ name: z.string() });

/** A server's commands, or the application's global ones without `/guilds/<id>`. */
const COMMANDS = /^\/applications\/(\d+)(?:\/guilds\/(\d+))?\/commands(?:\/(\d+))?$/;

/** The key of a server's commands, or of the global ones with no server. */
const commandsKey = (applicationId: string, guildId: string | null) =>
  `${applicationId}:${guildId ?? 'global'}`;

/** The test's view of the applications' commands; `guild` is the server they default to. */
export const commandControls = (store: AppStore, guild: string) => ({
  /** The names of the application's commands in the server, or its global ones with null. */
  commandsIn: (applicationId: string, guildId: string | null = guild) =>
    (store.commands.get(commandsKey(applicationId, guildId)) ?? []).map((command) => command.name),
  /**
   * A command the bot has of its own, which Operation must leave alone: in the server, or global
   * with null.
   */
  addCommand: (applicationId: string, name: string, guildId: string | null = guild) => {
    const key = commandsKey(applicationId, guildId);

    store.commands.set(key, [...(store.commands.get(key) ?? []), { id: `own-${name}`, name }]);
  },
  /** Forgets the application's commands, in the server and global. */
  clearCommands: (applicationId: string) => {
    store.commands.delete(commandsKey(applicationId, guild));
    store.commands.delete(commandsKey(applicationId, null));
  },
});

const ORIGINAL = /^\/webhooks\/\d+\/([^/]+)\/messages\/@original$/;

type Call = { method: string; path: string; body: Record<string, unknown> };

const commandsAnswer = (store: AppStore, call: Call, match: RegExpExecArray) => {
  const [, applicationId = '', guildId, commandId] = match;
  const key = commandsKey(applicationId, guildId ?? null);
  const list = store.commands.get(key) ?? [];

  if (call.method === 'GET') return json(list);

  if (call.method === 'DELETE') {
    store.commands.set(
      key,
      list.filter((command) => command.id !== commandId),
    );

    return new Response(null, { status: 204 });
  }

  const { name } = NewCommand.parse(call.body);
  const existing = list.find((command) => command.name === name);

  if (existing) return json(existing);

  store.next += 1;

  const command = { id: String(store.next), name };

  store.commands.set(key, [...list, command]);

  return json(command, 201);
};

/** Answers the bot's application, command and `@original` calls; undefined for any other. */
export const appAnswer = (
  store: AppStore,
  app: { id: string; name: string; verify_key: string },
  call: Call,
) => {
  if (call.path === '/applications/@me') {
    if (call.method === 'PATCH') {
      store.endpoints.set(app.id, Patch.parse(call.body).interactions_endpoint_url);
    }

    return json({ ...app, interactions_endpoint_url: store.endpoints.get(app.id) ?? null });
  }

  const commands = COMMANDS.exec(call.path);

  if (commands) return commandsAnswer(store, call, commands);

  const original = ORIGINAL.exec(call.path)?.[1];

  if (call.method === 'GET' && original) {
    const id = store.originals.get(original);

    return id ? json({ id }) : json({ message: 'Unknown Message', code: 10_008 }, 404);
  }

  return undefined;
};
