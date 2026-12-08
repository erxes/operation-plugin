import { z } from 'zod';

/** The plugin's name in core: tables, permissions, events and the UI remote all start with it. */
export const PLUGIN = 'operation';

/** Every setting the API reads. Nothing else touches `process.env`. */
const Env = z.object({
  PORT: z.coerce.number().int().positive().default(3399),
  /** Postgres as the plugin's own role (`pnpm db:plugin-role operation` in core). */
  DATA_URL: z.url(),
  /** Core's address, without `/core/v1`. */
  CORE_URL: z.url(),
  /** This plugin's secret from core's `CORE_PLUGIN_KEYS`. */
  PLUGIN_SECRET: z.string().min(32),
  /** Where core and browsers reach this API. */
  PUBLIC_URL: z.url().default('http://localhost:3399'),
  /** The UI remote's entry; the built UI is served at `/ui` unless this points elsewhere. */
  UI_ENTRY_URL: z.url().optional(),
  /** The built UI to serve at `/ui` (the image sets it). */
  UI_DIR: z.string().optional(),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  VERSION: z.string().default('0.1.0'),
  /**
   * Encrypts the GitHub App keys at rest: 32 random bytes in base64 (`openssl rand -base64 32`).
   * Changing it makes every stored key unreadable, and GitHub must be connected again.
   */
  SECRETS_KEY: z.base64().refine((key) => Buffer.from(key, 'base64').length === 32, {
    message: 'SECRETS_KEY must be 32 bytes in base64',
  }),
  /** GitHub's website and API: GitHub Enterprise Server's, or a test server's. */
  GITHUB_URL: z.url().default('https://github.com'),
  GITHUB_API_URL: z.url().default('https://api.github.com'),
  /** Discord's REST API, or a test server's. */
  DISCORD_API_URL: z.url().default('https://discord.com/api/v10'),
  /** Discord's website, where a member signs in to link their account, or a test server's. */
  DISCORD_URL: z.url().default('https://discord.com'),
  /** Traces go to this OTLP collector; the SDK reads the other OTEL_* variables itself. */
  OTEL_EXPORTER_OTLP_ENDPOINT: z.url().optional(),
});

const env = Env.parse(process.env);

export const config = {
  port: env.PORT,
  dataUrl: env.DATA_URL,
  coreUrl: env.CORE_URL,
  pluginSecret: env.PLUGIN_SECRET,
  publicUrl: env.PUBLIC_URL.replace(/\/+$/, ''),
  uiEntryUrl: env.UI_ENTRY_URL ?? `${env.PUBLIC_URL.replace(/\/+$/, '')}/ui/remoteEntry.js`,
  uiDir: env.UI_DIR,
  logLevel: env.LOG_LEVEL,
  version: env.VERSION,
  secretsKey: Buffer.from(env.SECRETS_KEY, 'base64'),
  githubUrl: env.GITHUB_URL.replace(/\/+$/, ''),
  githubApiUrl: env.GITHUB_API_URL.replace(/\/+$/, ''),
  discordApiUrl: env.DISCORD_API_URL.replace(/\/+$/, ''),
  discordUrl: env.DISCORD_URL.replace(/\/+$/, ''),
  tracing: Boolean(env.OTEL_EXPORTER_OTLP_ENDPOINT),
};
