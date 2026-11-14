# api

Node 26 runs the TypeScript directly; imports carry `.ts` and `#/` is `src/`.

- `src/main.ts` starts in this order: migrations, `core.registerManifest(manifest)`,
  then the server. Core installs the plugin itself in
  development (`PLUGINS_AUTO_INSTALL`).
- `src/config.ts` is the only file that reads `process.env`.
- `src/core.ts` holds the core client and the manifest. Every permission, event
  and kind in the manifest starts with `operation.`. A new scope waits for the
  owner's approval, so ask for one only when a procedure needs it.
- `src/server.ts` verifies the session token on `/api/rpc/*` and hands
  procedures `context.member` (`PluginMember`: `orgId`, `userId`, `can()`,
  `canChange()`). Core runs automation actions at `/api/automations/actions/:type`
  with its own token (`verifyCoreCall`).
- `src/orpc.ts`: build every procedure on `reads()` or `writes(action)`. Reads
  need no permission (every old `*Read` action was `always: true`); writes
  check the permission and that the organisation isn't read-only. Both run the
  handler in `withOrg(member.orgId)`, so row-level security shows `context.tx`
  one organisation's rows. Queries carry no org filter; only an insert sets
  `orgId`, from `context.member`.
- Every procedure has a zod `.input()` and `.output()`. A row's schema is
  drizzle-zod's `createSelectSchema(table).omit({ orgId: true })`, and handlers
  select and return `getTableColumns(table)` without `orgId`. After a contract
  change, `pnpm openapi` rewrites `openapi.json`.
- Batch per-item queries (`inArray`, one multi-row insert). A loop that must
  run in order goes through `inOrder` (`src/lib/sequence.ts`).
- `settings.me` returns the member's id, their `operation.*` permissions and
  `canChange`. The UI uses it to hide what would be refused. Keep it the only
  place the UI learns permissions.
- Background work runs per organisation in its own `withOrg`, as
  `runCycleCheck(orgIds)` in `modules/cycles/job.ts` does. Nothing schedules it:
  core can't list a plugin's installations, and that gap waits on core rather
  than a plugin-side list.
- Call core (`core.forOrg(orgId)...`) outside `context.tx`; a failed core call
  must not roll back the plugin's own change.
- Tests: `vite-plus/test`, run with `call(procedure, input, { context: { member } })`.
  `src/test/setup.ts` gives each file its own database, owned by a role without
  BYPASSRLS and with core's `core-functions.sql`, so row-level security is real
  in tests.
