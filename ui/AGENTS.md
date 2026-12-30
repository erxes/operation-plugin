# ui

The Module Federation remote `operation_ui`. web loads `./config` (`CONFIG`)
and renders `./operation` (the `Operation` export) under `/operation/*`.

- `rsbuild.config.ts` declares web's shared singletons with `import: false`,
  reading the list from `erxes-ui/federation`, so it follows the installed
  erxes-ui. A missing name bundles a second copy and breaks at runtime.
- A feature is a folder in `src/modules` (`src/modules/tasks`); what features
  share sits in `src`, such as `src/orpc.ts`. A folder's own
  files import as `./`; anything else as `@/<feature>/…` (`src/modules`) or
  `~/…` (`src`), set in `tsconfig.json` and `rsbuild.config.ts`. Lint refuses `../`.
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
- Tasks, projects, cycles and triage requests are core record types
  (`config.tsx` `recordTypes`, slots in each `modules/<kind>/record/`). Open one with
  `useOpenRecord().open`, start one with `openNew`; its own page is erxes-ui's
  `RecordPage`. Customers and companies get Tasks and Projects tabs
  (`modules/contacts/RelationTabs.tsx`). A task's and a project's own page opens
  on Overview (`pageTab`: the description and what the record holds); in the
  panel the description leads the Detail tab, about four lines of it.
- A record's slots: `Title` is the name and nothing else; `Subtitle` its key, its
  status to change and whom it is for; `Summary` what to do now, such as a request's
  decision in triage (`modules/triages/record/TriageCard.tsx`); `Detail` its
  `PanelSection`s, an optional row marked `empty` while it has no value. The panel and
  its sections bring their own padding. Every name is one click from its record:
  `ContactLink`, `RecordLink`, `MemberField` (`components/MemberPicker.tsx`).
- A form's label is above its control, short fields share a row in `PanelFormColumns`,
  and the optional rest waits in `PanelFormMore`. An action that asks something (decline,
  log time, repeat) asks in the record with `RecordActionForm`, never in a dialog.
- Time tracking (`modules/time`): a task's Detail has its timer and Log time, its
  Time tab every entry. The running timer is the config's `floatingWidget`, in
  the corner of every erxes page; the timesheet is `/operation/timesheet` and
  core's Reports › Operation › Timesheet (the config's `reports`).
- The inbox (`modules/inbox`, `/operation/inbox`, first in the sidebar with its unread
  count) is core's notifications, read with core's typed client: Operation's own and
  core's mentions in notes on Operation's records, one row per record. A row opens its
  record in core's panel and marks it read; core's `inbox` live topic refreshes it.
- Data goes through `src/orpc.ts`: `useQuery(orpc.tasks.list.queryOptions(...))`,
  `useMutation(orpc.tasks.create.mutationOptions(...))`. Types come from
  `api/src/router.ts`; after a mutation, invalidate `orpc.<group>.key()`.
- `Operation` is wrapped in `IconsProvider`; without it `IconComponent` renders
  a placeholder instead of the team's icon.
- Permissions: `lib/me.ts` reads `settings.me` once. `me.can('task.update')`
  hides or disables what the API would refuse; the API still decides. A
  disabled `<fieldset>` turns off every picker in a record's side panel.
- Members (names, avatars, search) go through `lib/members.ts`: core's API
  with the member's session. A customer or company field is erxes-ui's
  `ContactRelationInput` (`components/ContactPicker.tsx`). Live updates:
  `useLive(topics, keys)` from `lib/live.ts`.
- `src/styles.css` builds the plugin's own Tailwind utilities;
  `addOperationStyles()` (`pluginStyles.ts`) adds the classes web lacks, on
  the pages and in each record core's panel shows.
- Text uses `t(key, 'English default')` from `react-i18next`.
- Development: `pnpm dev:ui` serves `http://localhost:3099/remoteEntry.js`;
  web loads it from the manifest's `UI_ENTRY_URL` or from its own
  `PUBLIC_PLUGINS=operation_ui@http://localhost:3099/remoteEntry.js`.
