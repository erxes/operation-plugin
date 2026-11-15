# ui

The Module Federation remote `operation_ui`. web loads `./config` (`CONFIG`)
and renders `./operation` (the `Operation` export) under `/operation/*`.

- `rsbuild.config.ts` declares web's shared singletons with `import: false`,
  reading the list from `erxes-ui/federation`, so it follows the installed
  erxes-ui. A missing name bundles a second copy and breaks at runtime.
- Build pages from `erxes-ui` components and its root export only. erxes-ui is
  on Base UI: compose with the `render` prop
  (`<Button render={<Link to={...} />}>`), not `asChild`. The host provides
  React, the router, the query client and erxes-ui; web's CSS styles them.
- web's stylesheet holds only the Tailwind classes web, erxes-ui and BlockNote
  already use. Many `md:`/`lg:` variants, arbitrary values and sizes such as
  `h-16`, `max-w-xl` and `w-96` are missing and do nothing. Use existing
  host-generated classes for fixed sizes. Runtime values go in a
  `cssVariables` object typed ``Record<`--${string}`, string>``, passed as
  `style={cssVariables}` and read by exact variable classes already used in web
  or erxes-ui; use `lib/useWide.ts` instead of breakpoint classes.
  `components/DetailLayout.tsx` is the record page: main plus side panel when wide, one column when narrow.
- Data goes through `src/orpc.ts`: `useQuery(orpc.tasks.list.queryOptions(...))`,
  `useMutation(orpc.tasks.create.mutationOptions(...))`. Types come from
  `api/src/router.ts`; after a mutation, invalidate `orpc.<group>.key()`.
- `Operation` is wrapped in `IconsProvider`; without it `IconComponent` renders
  a placeholder instead of the team's icon.
- Permissions: `lib/me.ts` reads `settings.me` once. `me.can('task.update')`
  hides or disables what the API would refuse; the API still decides. A
  disabled `<fieldset>` turns off every picker in a record's side panel.
- Members (names, avatars, search) and contacts go through `lib/members.ts`
  and `lib/contacts.ts`: core's API with the member's session inside erxes,
  Operation's `members` and `contacts` in standalone. Live updates:
  `useLive(topics, keys)` from `lib/live.ts`; standalone gets no live signals
  and refetches on focus instead.
- `src/standalone/` is standalone Operation's own page: the `standalone`
  environment in `rsbuild.config.ts` builds it into `dist/standalone` with
  React, the router, the query client, i18n, nuqs and erxes-ui bundled, and
  its own Tailwind utilities (`standalone/styles.css`). `STANDALONE`
  (`lib/host.ts`) is set at build time. `/operation/*` is the same
  `Operation` on `/api/rpc` with Operation's cookie; a 401 opens
  `/auth/erxes`. `pnpm dev:app` serves it on 3097 and proxies `/auth` and
  `/api` to `OPERATION_STANDALONE_PORT`.
- Text uses `t(key, 'English default')` from `react-i18next`.
- Development: `pnpm dev:ui` serves `http://localhost:3099/remoteEntry.js`;
  web loads it from the manifest's `UI_ENTRY_URL` or from its own
  `PUBLIC_PLUGINS=operation_ui@http://localhost:3099/remoteEntry.js`.
