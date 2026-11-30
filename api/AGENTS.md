# api

Node 26 runs the TypeScript directly; imports carry `.ts` and `#/` is `src/`.

- `src/main.ts` starts in this order: migrations, `core.registerManifest(manifest)`,
  then the server. Core installs the plugin itself in
  development (`PLUGINS_AUTO_INSTALL`).
- `src/config.ts` is the only file that reads `process.env`.
- `src/core.ts` holds the core client and the manifest. Every permission, event
  and kind in the manifest starts with `operation.`. A new scope waits for the
  owner's approval, so ask for one only when a procedure needs it.
- `src/server.ts` verifies the session token on `/api/rpc/*` and `/api/v1/*`
  (the same procedures as REST, documented at `/api/openapi/member.json`) and hands
  procedures `context.member` (`PluginMember`: `orgId`, `userId`, `can()`,
  `canChange()`). Core runs automation actions at `/api/automations/actions/:type`
  with its own token (`verifyCoreCall`).
- `src/orpc.ts`: build every procedure on `reads(action)` or `writes(action)`.
  Both check the permission and run the handler in `withOrg(member.orgId)`, so
  row-level security shows `context.tx` one organisation's rows. Queries carry
  no org filter; only an insert sets `orgId`, from `context.member`. A change
  that calls core is `writesThroughCore(action)`, with no transaction: it reads
  in one `withOrg`, calls core, then writes in another (`modules/properties.ts`).
- Tasks and projects take Data Extensions fields (the manifest's `objects`,
  `src/objects.ts`): core keeps the fields and draws the Fields tab,
  `propertiesData` keeps the values by field id, core reads them from the views
  in `drizzle/0012_record_fields.sql` as `custom_fields`, and `setProperties`
  saves a patch once core's `dataValues.check` has checked it.
- Every procedure has a zod `.input()` and `.output()`. A row's schema is
  drizzle-zod's `createSelectSchema(table).omit({ orgId: true })`, and handlers
  select and return `getTableColumns(table)` without `orgId`. After a contract
  change, `pnpm openapi` rewrites `openapi.json`.
- Batch per-item queries (`inArray`, one multi-row insert). A loop that must
  run in order goes through `inOrder` (`src/lib/sequence.ts`).
- `settings.me` returns the member's id, their `operation.*` permissions and
  `canChange`. The UI uses it to hide what would be refused. Keep it the only
  place the UI learns permissions.
- Background work is core's jobs (the manifest's `jobs` in `src/core.ts`, run by
  `src/jobs.ts`): core
  POSTs each to `/api/jobs/<name>` (checked by `verifyCoreJob`), a `cron` one once
  per organisation that has the plugin, and retries until it answers 2xx. A job
  runs in that organisation's `withOrg`, as `checkOrgCycles` in
  `modules/cycles/job.ts` does, and must be safe to repeat.
- Call core (`core.forOrg(orgId)...`) outside `context.tx`; a failed core call
  must not roll back the plugin's own change.
- Tests: `vite-plus/test`, run with `call(procedure, input, as(member))`
  (`src/test/helpers.ts`); `as(member, core)` gives a procedure that reads core
  the fake core's client.
  `src/test/setup.ts` gives each file its own database, owned by a role without
  BYPASSRLS and with core's `core-functions.sql`, so row-level security is real
  in tests.
