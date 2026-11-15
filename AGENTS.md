# Operation

Teams, tasks, projects, cycles and triage

An erxes plugin for the new core (Postgres). `api/` is the API: Express 5,
oRPC and Drizzle. `ui/` is the Module Federation remote web loads. Read the
`AGENTS.md` in the folder you edit. `api/src/modules/tasks` and `ui/src/tasks`
are the fullest feature: copy their shape for a new one.

<!-- quality:start -->

## Quality

Every erxes repo on the new stack has this section, unchanged. The brackets name the checks that
enforce a rule; `review` marks the part no tool can check. The rewrite keeps every feature and improves the
architecture. Agents write the code and the checks judge it, so a green check lets a change ship
without line-by-line review.

- `vp run check` is the type check: oxfmt, type-aware oxlint on tsrs and knip in about 10 s. Run it after each edit and before each commit; it replaces `tsc`. `vp run fix` formats and autofixes. [vp run check]
- Port what a feature does, not its code. Fix what the old code got wrong instead of carrying it over. [review]
- Use a maintained library when one does the job. Keep dependencies near their latest release and off deprecated APIs. [typescript/no-deprecated, review]
- One way to do each job. Search for the existing helper before writing one, merge the repeats you find, delete what nothing uses. [knip, review]
- Types flow from the database schema to the contract to the UI. Infer them, so each shape is written once. [pnpm check:generated, review]
- Parse outside input with zod and narrow it, so the code needs no `any`, cast or `!`. [typescript/no-explicit-any, typescript/no-unsafe-type-assertion, typescript/no-non-null-assertion]
- Lint and type rules are the spec: when one fires, fix the code. Silencing it is never the fix, whether by a disable comment, `@ts-ignore`, an override, an ignore, a weaker option or a raised limit. A rule that is wrong changes in its own PR. [typescript/ban-ts-comment, review]
- Split a file or function that outgrows its limit by responsibility (router, service, queries). [max-lines, max-lines-per-function, review]
- Finish the work in the change, with no TODO or FIXME left in code. [no-warning-comments]
- Tests call the public interface (HTTP, the typed client, the rendered page) and assert what it does, never source strings or code shapes. [review]
- Every test runs: a skipped test or an empty suite fails the run. A failing test gets its code or its wrong expectation fixed, never loosened or deleted. [vp run test, review]
- Log through the structured logger, with the facts as fields. A caught error is rethrown or logged with its context. [no-console, review]
- Make the long-term change in one go, with no backward-compatibility shim, stopgap or speculative option. [review]
- Docs, PRs and copy are short: plain words, active voice, what it does or the number. [review]

<!-- quality:end -->

## This repo

- `vp run check` runs the escape guard, format, lint, types, knip, the docs guard
  and `pnpm check:generated`. The drift check compares migrations with the schema
  and `api/openapi.json` with the router's request and response schemas. After a
  deliberate contract change, run `pnpm openapi` and commit the document.
- Other gates: `vp run test` on real Postgres via `DATA_TEST_URL`,
  `pnpm test:migration` (the Mongo import kit, `node:test`), `pnpm check:rls`,
  `pnpm build`. `vp run fix` formats and fixes lint.
- Core finds the plugin by these names, so they stay fixed: plugin `operation`,
  remote `operation_ui` exposing `./config` and `./operation`, pages under `/operation/*`.
- Every table, index and constraint starts with `operation_`, and every table has
  `org_id` with forced row-level security, or is listed in `tools/no-org-id.sql`
  with the reason. Core and other plugins share the database. [pnpm check:rls]
- The lint rules are `@erxes/lint`'s preset (`vite.config.ts`). It,
  `tools/test/no-skips.ts` and `tools/check-rls.sql` come from core unchanged, as
  does the quality section above. Change them in core.
- The plugin reaches core only through `@erxes/plugin-sdk` (`api/src/core.ts`),
  the UI's `pluginFetch`, and core's typed contract client for team members and
  contacts inside erxes (`ui/src/lib/members.ts`, `ui/src/lib/contacts.ts`). It
  never reads `core_*` tables or imports core code.
- Members are signed in by core: the UI sends a session token, the API checks it
  with `verifyPluginSession`.
- Standalone Operation (`OPERATION_STANDALONE_URL`, with `{subdomain}` for one
  address per organisation) runs on `OPERATION_STANDALONE_PORT`:
  `api/src/standalone` and `ui/src/standalone`. Team members sign in with erxes
  (OAuth with PKCE) and get the same procedures and pages. Team members and
  contacts come through Operation's API with the plugin's token (`members`,
  `contacts`; scopes `users:read`, `customers:read`). That port takes only
  Operation's cookie; the API web calls takes only bearer tokens.
- Skills in `.agents/skills/`: `endpoint` for a procedure, `schema-change` for a
  table or column, `verify` before calling a change done.
- This repo ports the old erxes `operation` plugin. Work through
  `MIGRATION.md` with the `plugin-migrate` skill. Teams, statuses, tasks,
  projects, milestones, cycles, triage, notes, activity, templates, tags and
  settings are ported; the open items are under "Not ported" there.
  `pnpm migrate:import` copies one organisation's old Mongo data in.
- Development: `pnpm dev:api` restarts on any file change in this repo, so
  write screenshots and scratch output outside it.
- What core promises plugins, and what counts as a breaking change, is core's
  `plugin-contract` skill (erxes repo, branch `postgre`).
