import { defineConfig, devices } from '@playwright/test';
import { OWNER_STATE, type PluginOptions } from './fixtures.ts';

// The stack under test: deploy/docker-compose.yml, as CI starts it. A local run on other
// ports sets E2E_BASE_URL and E2E_PLUGIN_URL to the stack's UI_PORT and OPERATION_PORT.
const { CI, E2E_BASE_URL, E2E_PLUGIN_URL } = process.env;

const pluginURL = E2E_PLUGIN_URL ?? 'http://localhost:3399';

/**
 * Daily flows in Chromium against core's web with this plugin installed, on a fresh
 * database. The setup project creates the organisation through core's API; every spec
 * reuses its owner session. Each flow runs in the light and the dark theme, so axe
 * checks contrast in both.
 */
export default defineConfig<object, PluginOptions>({
  testDir: '.',
  outputDir: 'test-results',
  fullyParallel: true,
  forbidOnly: Boolean(CI),
  // CI's runner also hosts the whole stack: with four browsers the API answered after the
  // 5 s an expect waits, and pages failed while still loading.
  workers: 2,
  reporter: CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: E2E_BASE_URL ?? 'http://localhost:8080',
    pluginURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'setup', testMatch: 'owner.setup.ts' },
    ...(['light', 'dark'] as const).map((colorScheme) => ({
      name: colorScheme,
      dependencies: ['setup'],
      use: {
        ...devices['Desktop Chrome'],
        colorScheme,
        storageState: OWNER_STATE,
        // The manifest gives browsers the plugin as http://operation:<port>, its name
        // on the stack's network; the stack publishes it on this host.
        launchOptions: { args: ['--host-resolver-rules=MAP operation 127.0.0.1'] },
      },
    })),
  ],
});
