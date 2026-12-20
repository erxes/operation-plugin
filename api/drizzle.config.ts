import { defineConfig } from 'drizzle-kit';

// `pnpm db:generate` writes a SQL migration from changes in the schema files below.
// The API applies pending migrations on startup (src/db/migrate.ts).
export default defineConfig({
  dialect: 'postgresql',
  schema: [
    './src/db/schema.ts',
    './src/db/taskLinks.ts',
    './src/db/org.ts',
    './src/db/github.ts',
    './src/db/planning.ts',
    './src/db/time.ts',
  ],
  out: './drizzle',
  casing: 'snake_case',
  // Same table as the API's migrator.
  migrations: { schema: 'public', table: '__drizzle_migrations_operation' },
  // Core and other plugins share the database: drizzle-kit must never see their tables.
  tablesFilter: ['operation_*'],
  strict: true,
  verbose: true,
});
