import type { KnipConfig } from 'knip';

const config: KnipConfig = {
  workspaces: {
    '.': {
      entry: ['{tools,migration,scripts}/*.ts'],
      project: ['*.ts', '{tools,migration,scripts,e2e}/**/*.ts'],
      // Oxlint runs tsrs-lint through OXLINT_TSGOLINT_PATH in the check task.
      ignoreDependencies: ['tsrs'],
    },
    api: {
      entry: ['scripts/*.ts'],
      project: ['src/**/*.ts', 'scripts/**/*.ts'],
    },
    ui: {
      entry: ['src/config.tsx', 'src/Operation.tsx'],
      project: ['src/**/*.{ts,tsx,css}'],
    },
  },
};

export default config;
