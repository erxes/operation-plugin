# ui

The Module Federation remote `operation_ui`. core-ui loads `./config` (`CONFIG`)
and renders `./operation` (the `Operation` export) under `/operation/*`.

- `rsbuild.config.ts` lists core-ui's `SHARED` singletons with `import: false`.
  Keep the list identical to `apps/core-ui/rsbuild.config.ts` in core; a missing
  name bundles a second copy and breaks at runtime.
- Build pages from `erxes-ui` components and its root export only. The host
  provides React, the router, the query client and erxes-ui; core-ui's CSS
  styles them, so use Tailwind classes core-ui already uses.
- Data goes through `src/orpc.ts`: `useQuery(orpc.items.list.queryOptions(...))`,
  `useMutation(orpc.items.create.mutationOptions(...))`. Types come from
  `api/src/router.ts`; after a mutation, invalidate `orpc.<group>.key()`.
- core-ui's stylesheet holds only the Tailwind classes core-ui, erxes-ui and
  BlockNote already use. Many `md:`/`lg:` variants, arbitrary values and
  sizes such as `h-16`, `max-w-xl` and `w-96` are missing and do nothing. Use an
  inline `style` for one-off sizes, and `lib/useWide.ts` (a `min-width: 768px`
  media query) instead of breakpoint classes. `components/DetailLayout.tsx` is
  the record page: main plus side panel when wide, one column when narrow.
- `Operation` is wrapped in `IconsProvider`; without it `IconComponent` renders
  a placeholder instead of the team's icon.
- Permissions: `lib/me.ts` reads `settings.me` once. `me.can('task.update')`
  hides or disables what the API would refuse; the API still decides. A
  disabled `<fieldset>` turns off every picker in a record's side panel.
- Members (names, avatars, search) come from core's `/core/v1/users` through
  `lib/members.ts`. Live updates: `useLive(topics, keys)` from `lib/live.ts`.
- Text uses `t(key, 'English default')` from `react-i18next`.
- Development: `pnpm dev:ui` serves `http://localhost:3099/remoteEntry.js`;
  core-ui loads it from the manifest's `UI_ENTRY_URL` or from its own
  `PUBLIC_PLUGINS=operation_ui@http://localhost:3099/remoteEntry.js`.
