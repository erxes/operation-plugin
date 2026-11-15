import { config } from '#/config.ts';
import { core, manifest } from '#/core.ts';
import { pool } from '#/db/client.ts';
import { runMigrations } from '#/db/migrate.ts';
import { logger } from '#/logger.ts';
import { createApp } from '#/server.ts';
import { createStandaloneApp } from '#/standalone/app.ts';
import { cachedInstallCheck, coreInstallCheck } from '#/standalone/installed.ts';
import { assertOneOrg } from '#/standalone/sites.ts';

const applied = await runMigrations();

if (applied.length) logger.info({ applied }, 'applied migrations');

// Core installs it automatically in development and self-hosted (PLUGINS_AUTO_INSTALL).
await core.registerManifest(manifest);

const installed = cachedInstallCheck(coreInstallCheck(core));

const server = createApp({ core, installed }).listen(config.port, () => {
  logger.info(`API on ${config.publicUrl}, UI entry ${manifest.ui.entry}`);
});

// Standalone Operation ("Sign in with erxes") on its own port, when configured.
const { standalone: settings } = config;

if (settings) await assertOneOrg(settings);

const standalone =
  settings &&
  createStandaloneApp({ settings, coreUrl: config.coreUrl, core, installed }).listen(
    settings.port,
    () => {
      logger.info(`Standalone Operation on ${settings.url} (port ${settings.port})`);
    },
  );

const stop = () => {
  standalone?.close();
  server.close(() => void pool.end());
};

process.once('SIGTERM', stop);

process.once('SIGINT', stop);
