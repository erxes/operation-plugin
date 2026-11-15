import { z } from 'zod';

/** The plugin's name in core: tables, permissions, events and the UI remote all start with it. */
export const PLUGIN = 'operation';

/**
 * Standalone Operation's address: `https://operation.example.com`, or with
 * `{subdomain}` in the host, `https://{subdomain}.operation.example.com`, one
 * per organisation.
 */
const StandaloneUrl = z
  .string()
  .trim()
  .transform((url) => url.replace(/\/+$/, ''))
  .refine(
    (url) =>
      /^https?:\/\/[^/?#]+$/.test(url) &&
      URL.canParse(url.replace('{subdomain}', 'org')) &&
      url.split('{subdomain}').length <= 2 &&
      !url.slice(0, url.indexOf('//') + 2).includes('{'),
    'An http(s) address without a path; {subdomain} may stand for the organisation in its host',
  );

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
  /** web's origin, which calls this API from the browser. Defaults to CORE_URL's origin. */
  CORE_UI_URL: z.url().optional(),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  VERSION: z.string().default('0.1.0'),
  /** Traces go to this OTLP collector; the SDK reads the other OTEL_* variables itself. */
  OTEL_EXPORTER_OTLP_ENDPOINT: z.url().optional(),
  /** Proxies in front of standalone Operation whose `X-Forwarded-*` headers to trust. */
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(10).default(0),
  /** Standalone Operation's address in people's browsers; off when unset. May hold `{subdomain}`. */
  OPERATION_STANDALONE_URL: StandaloneUrl.optional(),
  /** The organisation a fixed standalone address serves; else the only one Operation serves. */
  OPERATION_STANDALONE_ORG: z
    .string()
    .regex(/^[\w-]{1,64}$/)
    .optional(),
  /** Core's address in people's browsers, where they sign in. Defaults to CORE_URL. */
  OPERATION_STANDALONE_CORE_URL: z.url().optional(),
  /** The port standalone Operation listens on, apart from the API web calls. */
  OPERATION_STANDALONE_PORT: z.coerce.number().int().positive().default(3337),
  /** Seals the sign-in cookie and core's tokens in `operation_web_sessions` (32+ characters). */
  OPERATION_SESSION_SECRET: z.string().min(32).optional(),
});

const env = Env.superRefine((value, ctx) => {
  if (Boolean(value.OPERATION_STANDALONE_URL) !== Boolean(value.OPERATION_SESSION_SECRET)) {
    ctx.addIssue({
      code: 'custom',
      path: ['OPERATION_SESSION_SECRET'],
      message:
        'Standalone Operation needs both OPERATION_STANDALONE_URL and OPERATION_SESSION_SECRET',
    });
  }

  if (value.OPERATION_STANDALONE_ORG && value.OPERATION_STANDALONE_URL?.includes('{subdomain}')) {
    ctx.addIssue({
      code: 'custom',
      path: ['OPERATION_STANDALONE_ORG'],
      message:
        'OPERATION_STANDALONE_URL with {subdomain} finds the organisation by address; drop OPERATION_STANDALONE_ORG',
    });
  }

  if (value.OPERATION_STANDALONE_URL && value.OPERATION_STANDALONE_PORT === value.PORT) {
    ctx.addIssue({
      code: 'custom',
      path: ['OPERATION_STANDALONE_PORT'],
      message: 'Standalone Operation needs a port of its own, apart from PORT',
    });
  }
}).parse(process.env);

const trimmed = (url: string) => url.replace(/\/+$/, '');

/** Standalone Operation's settings, or null while it is off. */
const standaloneOf = () => {
  if (!env.OPERATION_STANDALONE_URL || !env.OPERATION_SESSION_SECRET) return null;

  return {
    /** The address, `{subdomain}` and all: the manifest's redirect and each organisation's own. */
    url: env.OPERATION_STANDALONE_URL,
    org: env.OPERATION_STANDALONE_ORG ?? null,
    coreUrl: trimmed(env.OPERATION_STANDALONE_CORE_URL ?? env.CORE_URL),
    port: env.OPERATION_STANDALONE_PORT,
    sessionSecret: env.OPERATION_SESSION_SECRET,
    /** The built standalone app, beside the remote. */
    appDir: env.UI_DIR && `${trimmed(env.UI_DIR)}/standalone`,
    trustProxyHops: env.TRUST_PROXY_HOPS,
  };
};

export type StandaloneSettings = NonNullable<ReturnType<typeof standaloneOf>>;

export const config = {
  port: env.PORT,
  dataUrl: env.DATA_URL,
  coreUrl: env.CORE_URL,
  pluginSecret: env.PLUGIN_SECRET,
  publicUrl: env.PUBLIC_URL.replace(/\/+$/, ''),
  uiEntryUrl: env.UI_ENTRY_URL ?? `${env.PUBLIC_URL.replace(/\/+$/, '')}/ui/remoteEntry.js`,
  uiDir: env.UI_DIR,
  coreUiOrigin: new URL(env.CORE_UI_URL ?? env.CORE_URL).origin,
  logLevel: env.LOG_LEVEL,
  version: env.VERSION,
  tracing: Boolean(env.OTEL_EXPORTER_OTLP_ENDPOINT),
  standalone: standaloneOf(),
};
