# Migrating operation to the new core

From erxes/erxes `origin/main` (3347dbc74a), `operation_api` and `operation_ui`.
209 items, 12 of them gaps. Follow `.agents/skills/plugin-migrate`: one module at a time,
tick an item when it works on the new core, and tick a gap once filed, ending its line with `(filed <issue url>)`.

The old UI imports 77 symbols from `ui-modules` in 99 files; the host has no `ui-modules`, so each page rebuilds them from `erxes-ui`.
GraphQL types (44) are listed in `migration/inventory.json` for reference; procedures replace them.

## Not ported

183 items are done and 26 are open:

- Gaps in core, to file as issues: GitHub's public webhook and setup routes, segments, default roles.
- GitHub integration (tables, procedures, settings page, `GITHUB_*` env). It waits on core's public routes.
- Automation triggers "Milestone reached" and "Team work completed" are published with `isFirst`, `isLast` and `allReached`, which cover the old "some", "first", "last" and whole-project modes. "Every milestone or team in a chosen set" waits on core: a plugin can't read an automation's trigger settings.
- `cpGetProjects`, the client-portal query, has no caller until core has a client portal.

Other changes from the old plugin:

- Customer and company merges and deletions in core reach tasks, projects and triage requests through `core.customer.*` and `core.company.*` events (`POST /api/events`, scope `customers:read`), where the old plugin had a TRPC hook.
- "Project completed" fires when a task completes the project's last open task, as before; the automation actions take the old fields, and "Change a task" and "Change a project" replace the old "set property" action.

- Reads need a permission too: `operation.<record>.view`, where every old `*Read` action was `always: true`. Core's roles can't grant a plugin action by default yet, so until they can, an owner adds one of the plugin's ready-made sets to admins' and members' roles. Templates and tags go with `operation.task.view`, settings with `operation.team.view`.
- Permission sets, in core's role editor: Operation viewer (sees everything), Operation member (works on tasks and sends triage requests), Team lead (runs teams, projects, cycles and triage) and Operation admin (everything).
- Deleting a team deletes its tasks with it.
- Core's audit log (`core_record_audit()`, in the change's transaction) gets deletions of tasks, projects, teams, statuses, milestones and cycles, team membership changes, cycles ended early, declined triage and settings changes. Creating and editing records go on the record's Activity tab in core.
- History and notes are core's: each task, project, cycle and triage request has a timeline in the manifest (`timelines`), and the plugin publishes what happens to it (created, each changed field, status moves, assigned, linked, completed) with `core_publish_event` in the change's transaction. Notes are written on core's Activity tab. `pnpm migrate:notes` brings the old notes onto those timelines with their authors and dates (core's `activities.importNote`, scope `activities:write`). The old history still imports into `operation_activities`, which nothing reads: core has no way for a plugin to import past events without delivering them.
- The project chart counts scope by day, without the old per-status breakdown.
- Custom fields are core's record properties. A field group can be limited to some teams (tasks and projects) or projects (tasks), as old sales limited them to boards and pipelines.
- Import and export are CSV files on the Tasks and Projects pages: tasks import into the page's team, projects into the teams a row names. Rows that fail come back as a file. Custom fields aren't in the files.

## Plugin-wide

### Pages

- [x] `/operation/` (PageContainer) `operation_ui/src/modules/projects/Settings.tsx:16`
- [x] `/operation/` (PageContainer) `operation_ui/src/modules/team/TeamSettings.tsx:20`

### Core calls

- [x] core `users.find` → contract `users.list` (member needs team.view; keep user ids on the server) `operation_api/src/meta/import-export/export/getProjectExportData.ts:126`
- [x] core `tags.find` → plugin-owned `operation_tags` (core's tags are for customers and companies (decision 9)) `operation_api/src/meta/import-export/export/getProjectExportData.ts:137`
- [x] core `users.find` → contract `users.list` (member needs team.view; keep user ids on the server) `operation_api/src/meta/import-export/export/getTaskExportData.ts:194`
- [x] core `tags.find` → plugin-owned `operation_tags` (core's tags are for customers and companies (decision 9)) `operation_api/src/meta/import-export/export/getTaskExportData.ts:225`
- [x] core `tags.find` → plugin-owned `operation_tags` (core's tags are for customers and companies (decision 9)) `operation_api/src/meta/import-export/import/processTaskRows.ts:569`
- [x] core `fields.validateFieldValues` → plugin-owned `zod in the procedure input` `operation_api/src/meta/import-export/import/processTaskRows.ts:623`
- [x] core `users.find` → contract `users.list` (member needs team.view; keep user ids on the server) `operation_api/src/meta/import-export/import/processTaskRows.ts:775`
- [x] core `fields.find` → core record properties (`tasks.setProperties`); a file's columns cover the built-in fields `operation_api/src/meta/import-export/utils.ts:195`
- [x] core `fieldsGroups.find` → core record properties, limited to teams and projects `operation_api/src/meta/import-export/utils.ts:217`
- [x] core `configs.getConfig` → plugin-owned `operation_settings` (country and currency: organizations.current (sdk)) `operation_api/src/worker/dailyCheckCycles.ts:24`

### Events

- [x] `sendNotification` → sdk `notifications.create` (scope notifications:write; kind in manifest.notificationKinds) `operation_api/src/utils/notifications.ts:97`

### Routes

- [ ] POST `/integrations/github/webhook` (webhook) → **gap**: a public route, and core can't yet tell a public request's organisation `operation_api/src/main.ts:33`
- [ ] GET `/integrations/github/setup` → **gap**: a public route, and core can't yet tell a public request's organisation `operation_api/src/main.ts:35`

### Workers and crons

- [x] `operation_api/src/worker/dailyCheckCycles.ts` (path) → sdk manifest `jobs`: `cycles.check` runs hourly for each organisation (`api/src/core.ts`, `api/src/jobs.ts`)
- [x] `operation_api/src/worker/index.ts` (createMQWorkerWithListeners, path, upsertJobScheduler) → sdk core's job queue (`/api/jobs/<name>`, `verifyCoreJob`)

### Registrations

- [x] import-export `operation:task.task` (import) → plugin `tasks.import`, CSV read in the browser `operation_api/src/main.ts:82`
- [x] import-export `operation:task.task` (export) → plugin `tasks.export`, CSV written in the browser `operation_api/src/main.ts:107`
- [x] import-export `operation:project.project` (export) → `projects.list` paged in the browser; `projects.import` too `operation_api/src/main.ts:112`
- [x] notification `taskAssignee` (task) → sdk `manifest.notificationKinds` `operation_api/src/meta/notifications.ts:16`
- [x] notification `noteMention` (note) → sdk `manifest.notificationKinds` `operation_api/src/meta/notifications.ts:29`
- [x] notification `triageCreated` (triage) → sdk `manifest.notificationKinds` `operation_api/src/meta/notifications.ts:43`
- [x] notification `teamMemberAdded` (team) → sdk `manifest.notificationKinds` `operation_api/src/meta/notifications.ts:56`
- [x] permission `taskRead` (task) → sdk `manifest.permissions` (<plugin>.<record>.<verb>; own/team/all reach stays in the plugin) `operation_api/src/meta/permissions.ts:26` — `operation.task.view`
- [x] permission `taskCreate` (task) → sdk `manifest.permissions` (<plugin>.<record>.<verb>; own/team/all reach stays in the plugin) `operation_api/src/meta/permissions.ts:32`
- [x] permission `taskUpdate` (task) → sdk `manifest.permissions` (<plugin>.<record>.<verb>; own/team/all reach stays in the plugin) `operation_api/src/meta/permissions.ts:37`
- [x] permission `taskRemove` (task) → sdk `manifest.permissions` (<plugin>.<record>.<verb>; own/team/all reach stays in the plugin) `operation_api/src/meta/permissions.ts:42`
- [x] permission `taskAssign` (task) → sdk `manifest.permissions` (<plugin>.<record>.<verb>; own/team/all reach stays in the plugin) `operation_api/src/meta/permissions.ts:47`
- [x] permission `taskExportManage` (task) → sdk `manifest.permissions` (<plugin>.<record>.<verb>; own/team/all reach stays in the plugin) `operation_api/src/meta/permissions.ts:53`
- [x] permission `taskImportManage` (task) → sdk `manifest.permissions` (<plugin>.<record>.<verb>; own/team/all reach stays in the plugin) `operation_api/src/meta/permissions.ts:59`
- [x] permission `triageRead` (triage) → sdk `manifest.permissions` (<plugin>.<record>.<verb>; own/team/all reach stays in the plugin) `operation_api/src/meta/permissions.ts:86` — `operation.triage.view`
- [x] permission `triageCreate` (triage) → sdk `manifest.permissions` (<plugin>.<record>.<verb>; own/team/all reach stays in the plugin) `operation_api/src/meta/permissions.ts:92`
- [x] permission `triageUpdate` (triage) → sdk `manifest.permissions` (<plugin>.<record>.<verb>; own/team/all reach stays in the plugin) `operation_api/src/meta/permissions.ts:97`
- [x] permission `triageConvert` (triage) → sdk `manifest.permissions` (<plugin>.<record>.<verb>; own/team/all reach stays in the plugin) `operation_api/src/meta/permissions.ts:102`
- [x] permission `projectRead` (project) → sdk `manifest.permissions` (<plugin>.<record>.<verb>; own/team/all reach stays in the plugin) `operation_api/src/meta/permissions.ts:129` — `operation.project.view`
- [x] permission `projectCreate` (project) → sdk `manifest.permissions` (<plugin>.<record>.<verb>; own/team/all reach stays in the plugin) `operation_api/src/meta/permissions.ts:135`
- [x] permission `projectUpdate` (project) → sdk `manifest.permissions` (<plugin>.<record>.<verb>; own/team/all reach stays in the plugin) `operation_api/src/meta/permissions.ts:140`
- [x] permission `projectRemove` (project) → sdk `manifest.permissions` (<plugin>.<record>.<verb>; own/team/all reach stays in the plugin) `operation_api/src/meta/permissions.ts:145`
- [x] permission `projectExportManage` (project) → sdk `manifest.permissions` (<plugin>.<record>.<verb>; own/team/all reach stays in the plugin) `operation_api/src/meta/permissions.ts:150`
- [x] permission `milestoneRead` (milestone) → sdk `manifest.permissions` (<plugin>.<record>.<verb>; own/team/all reach stays in the plugin) `operation_api/src/meta/permissions.ts:177` — `operation.milestone.view`
- [x] permission `milestoneCreate` (milestone) → sdk `manifest.permissions` (<plugin>.<record>.<verb>; own/team/all reach stays in the plugin) `operation_api/src/meta/permissions.ts:183`
- [x] permission `milestoneUpdate` (milestone) → sdk `manifest.permissions` (<plugin>.<record>.<verb>; own/team/all reach stays in the plugin) `operation_api/src/meta/permissions.ts:188`
- [x] permission `milestoneRemove` (milestone) → sdk `manifest.permissions` (<plugin>.<record>.<verb>; own/team/all reach stays in the plugin) `operation_api/src/meta/permissions.ts:193`
- [x] permission `cycleRead` (cycle) → sdk `manifest.permissions` (<plugin>.<record>.<verb>; own/team/all reach stays in the plugin) `operation_api/src/meta/permissions.ts:219` — `operation.cycle.view`
- [x] permission `cycleCreate` (cycle) → sdk `manifest.permissions` (<plugin>.<record>.<verb>; own/team/all reach stays in the plugin) `operation_api/src/meta/permissions.ts:225`
- [x] permission `cycleUpdate` (cycle) → sdk `manifest.permissions` (<plugin>.<record>.<verb>; own/team/all reach stays in the plugin) `operation_api/src/meta/permissions.ts:230`
- [x] permission `cycleRemove` (cycle) → sdk `manifest.permissions` (<plugin>.<record>.<verb>; own/team/all reach stays in the plugin) `operation_api/src/meta/permissions.ts:235`
- [x] permission `cycleEnd` (cycle) → sdk `manifest.permissions` (<plugin>.<record>.<verb>; own/team/all reach stays in the plugin) `operation_api/src/meta/permissions.ts:240`
- [x] permission `teamRead` (team) → sdk `manifest.permissions` (<plugin>.<record>.<verb>; own/team/all reach stays in the plugin) `operation_api/src/meta/permissions.ts:265` — `operation.team.view`
- [x] permission `teamCreate` (team) → sdk `manifest.permissions` (<plugin>.<record>.<verb>; own/team/all reach stays in the plugin) `operation_api/src/meta/permissions.ts:271`
- [x] permission `teamUpdate` (team) → sdk `manifest.permissions` (<plugin>.<record>.<verb>; own/team/all reach stays in the plugin) `operation_api/src/meta/permissions.ts:276`
- [x] permission `teamRemove` (team) → sdk `manifest.permissions` (<plugin>.<record>.<verb>; own/team/all reach stays in the plugin) `operation_api/src/meta/permissions.ts:281`
- [x] permission `teamMemberManage` (team) → sdk `manifest.permissions` (<plugin>.<record>.<verb>; own/team/all reach stays in the plugin) `operation_api/src/meta/permissions.ts:286`
- [x] permission `noteRead` (note) → sdk `manifest.permissions` (<plugin>.<record>.<verb>; own/team/all reach stays in the plugin) `operation_api/src/meta/permissions.ts:308` — `operation.note.view`
- [x] permission `noteCreate` (note) → sdk `manifest.permissions` (<plugin>.<record>.<verb>; own/team/all reach stays in the plugin) `operation_api/src/meta/permissions.ts:314`
- [x] permission `noteUpdate` (note) → sdk `manifest.permissions` (<plugin>.<record>.<verb>; own/team/all reach stays in the plugin) `operation_api/src/meta/permissions.ts:319`
- [x] permission `noteRemove` (note) → sdk `manifest.permissions` (<plugin>.<record>.<verb>; own/team/all reach stays in the plugin) `operation_api/src/meta/permissions.ts:324`
- [x] permission `statusRead` (status) → sdk `manifest.permissions` (<plugin>.<record>.<verb>; own/team/all reach stays in the plugin) `operation_api/src/meta/permissions.ts:346` — `operation.status.view`
- [x] permission `statusCreate` (status) → sdk `manifest.permissions` (<plugin>.<record>.<verb>; own/team/all reach stays in the plugin) `operation_api/src/meta/permissions.ts:352`
- [x] permission `statusUpdate` (status) → sdk `manifest.permissions` (<plugin>.<record>.<verb>; own/team/all reach stays in the plugin) `operation_api/src/meta/permissions.ts:357`
- [x] permission `statusRemove` (status) → sdk `manifest.permissions` (<plugin>.<record>.<verb>; own/team/all reach stays in the plugin) `operation_api/src/meta/permissions.ts:362`
- [ ] default role `operation:admin` → **gap**: core roles are its own; a plugin cannot ship a role with grants `operation_api/src/meta/permissions.ts:371`
- [ ] default role `operation:user` → **gap**: core roles are its own; a plugin cannot ship a role with grants `operation_api/src/meta/permissions.ts:467`
- [ ] default role `operation:viewer` → **gap**: core roles are its own; a plugin cannot ship a role with grants `operation_api/src/meta/permissions.ts:522`
- [x] automation trigger `Task` → sdk `manifest.events` (published with core_publish_event()) `operation_api/src/modules/automations/constants.ts:302`
- [x] automation trigger `Project` → sdk `manifest.events` (published with core_publish_event()) `operation_api/src/modules/automations/constants.ts:312`
- [x] automation trigger `Project completed` → sdk `manifest.events` (published with core_publish_event()) `operation_api/src/modules/automations/constants.ts:322`
- [ ] automation trigger `Milestone reached` → sdk `manifest.events` (published with core_publish_event()) `operation_api/src/modules/automations/constants.ts:334`
- [ ] automation trigger `Team work completed` → sdk `manifest.events` (published with core_publish_event()) `operation_api/src/modules/automations/constants.ts:346`
- [x] automation action `Create task` → sdk `manifest.actions` (POST <api>/automations/actions/<type>, verifyCoreCall()) `operation_api/src/modules/automations/constants.ts:360`
- [x] automation action `Create project` → sdk `manifest.actions` (POST <api>/automations/actions/<type>, verifyCoreCall()) `operation_api/src/modules/automations/constants.ts:376`
- [ ] segment `projects` → **gap**: core has no segments for plugins `operation_api/src/modules/project/meta/segments.ts:12`
- [ ] segment `tasks` → **gap**: core has no segments for plugins `operation_api/src/modules/task/meta/segments/index.ts:25`

### Environment

- [ ] `GITHUB_APP_ID` → api/src/config.ts `operation_api/src/utils/githubClient.ts:18`
- [ ] `GITHUB_PRIVATE_KEY` → api/src/config.ts `operation_api/src/utils/githubClient.ts:19`
- [ ] `GITHUB_WEBHOOK_SECRET` → api/src/config.ts `operation_api/src/utils/githubWebhookHandler.ts:55`

## activity

### Tables

- [x] `operation_activities` from collection `operation_activities` (5 fields, draft `operationActivities` in migration/schema-draft.ts) `operation_api/src/modules/activity/db/definitions/activity.ts:13`

### Procedures

- [x] query `getOperationActivities` → procedure `activity.getOperationActivities` (returns `OperationActivityListResponse`) `operation_api/src/modules/activity/graphql/schemas/activity.ts:38`

## cycle

### Tables

- [x] `operation_cycles` from collection `operation_cycles` (11 fields, draft `operationCycles` in migration/schema-draft.ts) `operation_api/src/modules/cycle/db/definitions/cycle.ts:4`

### Procedures

- [x] query `getCycle` → procedure `cycle.getCycle` (returns `Cycle`) `operation_api/src/modules/cycle/graphql/schemas/cycle.ts:40`
- [x] query `getCycles` → procedure `cycle.getCycles` (returns `CycleListResponse`) `operation_api/src/modules/cycle/graphql/schemas/cycle.ts:40`
- [x] query `getCyclesActive` → procedure `cycle.getCyclesActive` (returns `CycleListResponse`) `operation_api/src/modules/cycle/graphql/schemas/cycle.ts:40`
- [x] query `getCycleProgress` → procedure `cycle.getCycleProgress` (returns `OperationProgress`) `operation_api/src/modules/cycle/graphql/schemas/cycle.ts:40`
- [x] query `getCycleProgressChart` → procedure `cycle.getCycleProgressChart` (returns `OperationProgressChart`) `operation_api/src/modules/cycle/graphql/schemas/cycle.ts:40`
- [x] query `getCycleProgressByMember` → procedure `cycle.getCycleProgressByMember` (returns `[OperationProgressByMember!]!`) `operation_api/src/modules/cycle/graphql/schemas/cycle.ts:40`
- [x] query `getCycleProgressByProject` → procedure `cycle.getCycleProgressByProject` (returns `[OperationProgressByProject!]!`) `operation_api/src/modules/cycle/graphql/schemas/cycle.ts:40`
- [x] mutation `createCycle` → procedure `cycle.createCycle` (returns `Cycle`) `operation_api/src/modules/cycle/graphql/schemas/cycle.ts:50`
- [x] mutation `updateCycle` → procedure `cycle.updateCycle` (returns `Cycle`) `operation_api/src/modules/cycle/graphql/schemas/cycle.ts:50`
- [x] mutation `removeCycle` → procedure `cycle.removeCycle` (returns `JSON`) `operation_api/src/modules/cycle/graphql/schemas/cycle.ts:50`
- [x] mutation `endCycle` → procedure `cycle.endCycle` (returns `JSON`) `operation_api/src/modules/cycle/graphql/schemas/cycle.ts:50`

### Pages

- [x] `/operation/team/:teamId/cycles` (CyclesPage) `operation_ui/src/modules/OperationMain.tsx:53`
- [x] `/operation/team/:teamId/cycles/:cycleId` (CycleDetailPage) `operation_ui/src/modules/OperationMain.tsx:54`

### Core calls

- [x] core `configs.getConfig` → plugin-owned `operation_settings` (country and currency: organizations.current (sdk)) `operation_api/src/modules/cycle/utils.ts:141`

## fields

### Core calls

- [x] core `tags.find` → plugin-owned `operation_tags` (core's tags are for customers and companies (decision 9)) `operation_api/src/modules/fields/fieldUtils.ts:294`
- [x] core `fields.validateFieldValues` → core `fields.check`, which refuses a field whose group isn't on the task's team or project `operation_api/src/modules/fields/validatePropertiesData.ts:7`

## githubIntegration

### Tables

- [ ] `operation_github_configs` from collection `operation_github_configs` (5 fields, draft `operationGithubConfigs` in migration/schema-draft.ts) `operation_api/src/modules/githubIntegration/db/definitions/githubConfig.ts:3`
- [ ] `operation_github_connections` from collection `operation_github_connections` (7 fields, draft `operationGithubConnections` in migration/schema-draft.ts) `operation_api/src/modules/githubIntegration/db/definitions/githubConnection.ts:3`
- [ ] `operation_github_milestone_mappings` from collection `operation_github_milestone_mappings` (7 fields, draft `operationGithubMilestoneMappings` in migration/schema-draft.ts) `operation_api/src/modules/githubIntegration/db/definitions/githubMilestoneMapping.ts:3`

### Procedures

- [ ] query `getGithubConfigByTeam` → procedure `githubIntegration.getGithubConfigByTeam` (returns `GithubConfig`) `operation_api/src/modules/githubIntegration/graphql/schemas/githubConfig.ts:21`
- [ ] query `getAllGithubConfigs` → procedure `githubIntegration.getAllGithubConfigs` (returns `[GithubConfig!]!`) `operation_api/src/modules/githubIntegration/graphql/schemas/githubConfig.ts:21`
- [ ] mutation `upsertGithubConfig` → procedure `githubIntegration.upsertGithubConfig` (returns `GithubConfig`) `operation_api/src/modules/githubIntegration/graphql/schemas/githubConfig.ts:26`
- [ ] mutation `operationGithubDisconnectTeam` → procedure `githubIntegration.operationGithubDisconnectTeam` (returns `DisconnectResponse`) `operation_api/src/modules/githubIntegration/graphql/schemas/githubConfig.ts:26`
- [ ] query `getGithubConnection` → procedure `githubIntegration.getGithubConnection` (returns `GithubConnection`) `operation_api/src/modules/githubIntegration/graphql/schemas/githubConnection.ts:26`
- [ ] query `getGithubConnections` → procedure `githubIntegration.getGithubConnections` (returns `[GithubConnection!]!`) `operation_api/src/modules/githubIntegration/graphql/schemas/githubConnection.ts:26`
- [ ] query `getGithubRepositories` → procedure `githubIntegration.getGithubRepositories` (returns `[GithubRepository]`) `operation_api/src/modules/githubIntegration/graphql/schemas/githubConnection.ts:26`
- [ ] mutation `disconnectGithubConnection` → procedure `githubIntegration.disconnectGithubConnection` (returns `DisconnectResponse`) `operation_api/src/modules/githubIntegration/graphql/schemas/githubConnection.ts:32`

### Pages

- [ ] `/operation/github-integration` (GithubIntegrationPage) `operation_ui/src/modules/OperationSettings.tsx:72`

## milestone

### Tables

- [x] `operation_milestones` from collection `operation_milestones` (5 fields, draft `operationMilestones` in migration/schema-draft.ts) `operation_api/src/modules/milestone/db/definitions/milestone.ts:4`

### Procedures

- [x] query `getMilestone` → procedure `milestone.getMilestone` (returns `Milestone`) `operation_api/src/modules/milestone/graphql/schemas/milestone.ts:34`
- [x] query `milestones` → procedure `milestone.milestones` (returns `MilestoneListResponse`) `operation_api/src/modules/milestone/graphql/schemas/milestone.ts:34`
- [x] query `milestoneProgress` → procedure `milestone.milestoneProgress` (returns `[MilestoneProgress]`) `operation_api/src/modules/milestone/graphql/schemas/milestone.ts:34`
- [x] mutation `createMilestone` → procedure `milestone.createMilestone` (returns `Milestone`) `operation_api/src/modules/milestone/graphql/schemas/milestone.ts:47`
- [x] mutation `updateMilestone` → procedure `milestone.updateMilestone` (returns `Milestone`) `operation_api/src/modules/milestone/graphql/schemas/milestone.ts:47`
- [x] mutation `removeMilestone` → procedure `milestone.removeMilestone` (returns `Milestone`) `operation_api/src/modules/milestone/graphql/schemas/milestone.ts:47`

## note

### Tables

- [x] `operation_notes` from collection `operation_notes` (5 fields, draft `operationNotes` in migration/schema-draft.ts) `operation_api/src/modules/note/db/definitions/note.tsx:4`

### Procedures

- [x] query `getNote` → procedure `note.getNote` (returns `Note`) `operation_api/src/modules/note/graphql/schemas/note.ts:27`
- [x] mutation `createNote` → procedure `note.createNote` (returns `Note`) `operation_api/src/modules/note/graphql/schemas/note.ts:31`
- [x] mutation `updateNote` → procedure `note.updateNote` (returns `Note`) `operation_api/src/modules/note/graphql/schemas/note.ts:31`
- [x] mutation `deleteNote` → procedure `note.deleteNote` (returns `JSON`) `operation_api/src/modules/note/graphql/schemas/note.ts:31`

## operation

### Pages

- [x] `/operation/settings/*` (OperationSettingsLayout) `operation_ui/src/modules/OperationMain.tsx:81`
- [x] `/operation/*` (OperationAppRoutes) `operation_ui/src/modules/OperationMain.tsx:96`

## project

### Tables

- [x] `operation_projects` from collection `operation_projects` (16 fields, draft `operationProjects` in migration/schema-draft.ts) `operation_api/src/modules/project/db/definitions/project.ts:4`

### Procedures

- [x] query `getProject` → procedure `project.getProject` (returns `Project`) `operation_api/src/modules/project/graphql/schema/project.ts:135`
- [x] query `getProjects` → procedure `project.getProjects` (returns `ProjectListResponse`) `operation_api/src/modules/project/graphql/schema/project.ts:135`
- [x] query `getProjectProgress` → procedure `project.getProjectProgress` (returns `OperationProgress`) `operation_api/src/modules/project/graphql/schema/project.ts:135`
- [x] query `getProjectProgressByMember` → procedure `project.getProjectProgressByMember` (returns `[OperationProgressByMember!]!`) `operation_api/src/modules/project/graphql/schema/project.ts:135`
- [x] query `getProjectProgressByTeam` → procedure `project.getProjectProgressByTeam` (returns `[OperationProgressByTeam!]!`) `operation_api/src/modules/project/graphql/schema/project.ts:135`
- [x] query `getProjectProgressChart` → procedure `project.getProjectProgressChart` (returns `OperationProgressChart`) `operation_api/src/modules/project/graphql/schema/project.ts:135`
- [x] query `getConvertedProject` → procedure `project.getConvertedProject` (returns `Project`) `operation_api/src/modules/project/graphql/schema/project.ts:135`
- [ ] query `cpGetProjects` → procedure `project.cpGetProjects` (returns `[Project]`) `operation_api/src/modules/project/graphql/schema/project.ts:135`
- [x] mutation `createProject` → procedure `project.createProject` (returns `Project`) `operation_api/src/modules/project/graphql/schema/project.ts:146`
- [x] mutation `updateProject` → procedure `project.updateProject` (returns `Project`) `operation_api/src/modules/project/graphql/schema/project.ts:146`
- [x] mutation `removeProject` → procedure `project.removeProject` (returns `JSON`) `operation_api/src/modules/project/graphql/schema/project.ts:146`

### Pages

- [x] `/operation/projects/:projectId` (ProjectLayout) `operation_ui/src/modules/OperationMain.tsx:41`
- [x] `/operation/projects/:projectId/overview` (ProjectDetailPage) `operation_ui/src/modules/OperationMain.tsx:43`
- [x] `/operation/team/:teamId/projects/:projectId` (ProjectLayout) `operation_ui/src/modules/OperationMain.tsx:60`
- [x] `/operation/team/:teamId/projects/:projectId/overview` (ProjectDetailPage) `operation_ui/src/modules/OperationMain.tsx:62`

### Events

- [x] `sendDbEventLog` → sdk `core_record_audit() in the same transaction` (or audit.record (audit:write)) `operation_api/src/modules/project/db/models/Project.ts:100`
- [x] `sendDbEventLog` → sdk `core_record_audit() in the same transaction` (or audit.record (audit:write)) `operation_api/src/modules/project/db/models/Project.ts:141`
- [x] `sendDbEventLog` → sdk `core_record_audit() in the same transaction` (or audit.record (audit:write)) `operation_api/src/modules/project/db/models/Project.ts:161`

## projects

### Pages

- [x] `/operation/projects` (ProjectsPage) `operation_ui/src/modules/OperationMain.tsx:36`
- [x] `/operation/team/:teamId/projects` (ProjectsPage) `operation_ui/src/modules/OperationMain.tsx:49`
- [x] `/operation/` (ProjectsTagsPage) `operation_ui/src/modules/projects/Settings.tsx:35`

## status

### Tables

- [x] `operation_statuses` from collection `operation_statuses` (6 fields, draft `operationStatuses` in migration/schema-draft.ts) `operation_api/src/modules/status/db/definitions/status.ts:4`

### Procedures

- [x] query `getStatus` → procedure `status.getStatus` (returns `Status`) `operation_api/src/modules/status/graphql/schema/status.ts:37`
- [x] query `getStatusesChoicesByTeam` → procedure `status.getStatusesChoicesByTeam` (returns `[StatusChoice]`) `operation_api/src/modules/status/graphql/schema/status.ts:37`
- [x] query `getStatusesByType` → procedure `status.getStatusesByType` (returns `[Status]`) `operation_api/src/modules/status/graphql/schema/status.ts:37`
- [x] mutation `addStatus` → procedure `status.addStatus` (returns `Status`) `operation_api/src/modules/status/graphql/schema/status.ts:43`
- [x] mutation `updateStatus` → procedure `status.updateStatus` (returns `Status`) `operation_api/src/modules/status/graphql/schema/status.ts:43`
- [x] mutation `deleteStatus` → procedure `status.deleteStatus` (returns `JSON`) `operation_api/src/modules/status/graphql/schema/status.ts:43`

### Pages

- [x] `/operation/team/status/:id` (TeamStatusPage) `operation_ui/src/modules/OperationSettings.tsx:51`
- [x] `/operation/status/:id` (TeamStatusPage) `operation_ui/src/modules/team/TeamSettings.tsx:44`

## task

### Tables

- [x] `operation_tasks` from collection `operation_tasks` (25 fields, draft `operationTasks` in migration/schema-draft.ts) `operation_api/src/modules/task/db/definitions/task.ts:4`
- [x] `operation_triage` from collection `operation_triage` (14 fields, draft `operationTriage` in migration/schema-draft.ts) `operation_api/src/modules/task/db/definitions/triage.ts:5`

### Procedures

- [x] query `getTask` → procedure `task.getTask` (returns `Task`) `operation_api/src/modules/task/graphql/schemas/task.ts:131`
- [x] query `getTasks` → procedure `task.getTasks` (returns `TaskListResponse`) `operation_api/src/modules/task/graphql/schemas/task.ts:131`
- [x] mutation `createTask` → procedure `task.createTask` (returns `Task`) `operation_api/src/modules/task/graphql/schemas/task.ts:136`
- [x] mutation `updateTask` → procedure `task.updateTask` (returns `Task`) `operation_api/src/modules/task/graphql/schemas/task.ts:136`
- [x] mutation `removeTask` → procedure `task.removeTask` (returns `Task`) `operation_api/src/modules/task/graphql/schemas/task.ts:136`
- [x] query `operationGetTriage` → procedure `task.operationGetTriage` (returns `Triage`) `operation_api/src/modules/task/graphql/schemas/triage.ts:67`
- [x] query `operationGetTriageList` → procedure `task.operationGetTriageList` (returns `TriageListResponse`) `operation_api/src/modules/task/graphql/schemas/triage.ts:67`
- [x] mutation `operationAddTriage` → procedure `task.operationAddTriage` (returns `Triage`) `operation_api/src/modules/task/graphql/schemas/triage.ts:72`
- [x] mutation `operationUpdateTriage` → procedure `task.operationUpdateTriage` (returns `Triage`) `operation_api/src/modules/task/graphql/schemas/triage.ts:72`
- [x] mutation `operationCancelTriage` → procedure `task.operationCancelTriage` (returns `Triage`) `operation_api/src/modules/task/graphql/schemas/triage.ts:72`
- [x] mutation `operationConvertTriageToTask` → procedure `task.operationConvertTriageToTask` (returns `Task`) `operation_api/src/modules/task/graphql/schemas/triage.ts:72`

### Pages

- [x] `/operation/tasks` (TasksPage) `operation_ui/src/modules/OperationMain.tsx:32`
- [x] `/operation/tasks/created` (TasksPage) `operation_ui/src/modules/OperationMain.tsx:33`
- [x] `/operation/tasks/:taskId` (TaskDetailPage) `operation_ui/src/modules/OperationMain.tsx:34`
- [x] `/operation/projects/:projectId/tasks/:taskId` (TaskDetailPage) `operation_ui/src/modules/OperationMain.tsx:37`
- [x] `/operation/projects/:projectId/tasks` (TasksLayout) `operation_ui/src/modules/OperationMain.tsx:44`
- [x] `/operation/team/:teamId/tasks` (TasksPage) `operation_ui/src/modules/OperationMain.tsx:52`
- [x] `/operation/team/:teamId/tasks/:taskId` (TaskDetailPage) `operation_ui/src/modules/OperationMain.tsx:55`
- [x] `/operation/team/:teamId/projects/:projectId/tasks/:taskId` (TaskDetailPage) `operation_ui/src/modules/OperationMain.tsx:56`
- [x] `/operation/team/:teamId/projects/:projectId/tasks` (TasksLayout) `operation_ui/src/modules/OperationMain.tsx:63`

### Events

- [x] `sendDbEventLog` → sdk `core_record_audit() in the same transaction` (or audit.record (audit:write)) `operation_api/src/modules/task/db/models/Task.ts:186`
- [x] `sendDbEventLog` → sdk `core_record_audit() in the same transaction` (or audit.record (audit:write)) `operation_api/src/modules/task/db/models/Task.ts:309`
- [x] `sendDbEventLog` → sdk `core_record_audit() in the same transaction` (or audit.record (audit:write)) `operation_api/src/modules/task/db/models/Task.ts:323`
- [x] `sendDbEventLog` → sdk `core_record_audit() in the same transaction` (or audit.record (audit:write)) `operation_api/src/modules/task/db/models/Task.ts:356`

## team

### Tables

- [x] `operation_teams` from collection `operation_teams` (7 fields, draft `operationTeams` in migration/schema-draft.ts) `operation_api/src/modules/team/db/definitions/team.ts:4`
- [x] `operation_team_members` from collection `operation_team_members` (3 fields, draft `operationTeamMembers` in migration/schema-draft.ts) `operation_api/src/modules/team/db/definitions/team.ts:21`

### Procedures

- [x] query `getTeam` → procedure `team.getTeam` (returns `Team`) `operation_api/src/modules/team/graphql/schemas/team.ts:32`
- [x] query `getTeams` → procedure `team.getTeams` (returns `[Team]`) `operation_api/src/modules/team/graphql/schemas/team.ts:32`
- [x] query `getTeamMembers` → procedure `team.getTeamMembers` (returns `[TeamMember]`) `operation_api/src/modules/team/graphql/schemas/team.ts:32`
- [x] query `getTeamEstimateChoises` → procedure `team.getTeamEstimateChoises` (returns `[EstimateChoice]`) `operation_api/src/modules/team/graphql/schemas/team.ts:32`
- [x] mutation `teamAdd` → procedure `team.teamAdd` (returns `Team`) `operation_api/src/modules/team/graphql/schemas/team.ts:39`
- [x] mutation `teamUpdate` → procedure `team.teamUpdate` (returns `Team`) `operation_api/src/modules/team/graphql/schemas/team.ts:39`
- [x] mutation `teamRemove` → procedure `team.teamRemove` (returns `Team`) `operation_api/src/modules/team/graphql/schemas/team.ts:39`
- [x] mutation `teamAddMembers` → procedure `team.teamAddMembers` (returns `[TeamMember]`) `operation_api/src/modules/team/graphql/schemas/team.ts:39`
- [x] mutation `teamRemoveMember` → procedure `team.teamRemoveMember` (returns `TeamMember`) `operation_api/src/modules/team/graphql/schemas/team.ts:39`

### Pages

- [x] `/operation/team` (PageContainer) `operation_ui/src/modules/OperationSettings.tsx:23`
- [x] `/operation/team` (TeamsSettingsPage) `operation_ui/src/modules/OperationSettings.tsx:42`
- [x] `/operation/team/details/:id` (TeamDetailPage) `operation_ui/src/modules/OperationSettings.tsx:43`
- [x] `/operation/team/members/:id` (TeamMembersPage) `operation_ui/src/modules/OperationSettings.tsx:47`
- [ ] `/operation/team/github/:id` (TeamGithubPage) `operation_ui/src/modules/OperationSettings.tsx:59`
- [x] `/operation/` (TeamsSettingsPage) `operation_ui/src/modules/team/TeamSettings.tsx:35`
- [x] `/operation/details/:id` (TeamDetailPage) `operation_ui/src/modules/team/TeamSettings.tsx:36`
- [x] `/operation/members/:id` (TeamMembersPage) `operation_ui/src/modules/team/TeamSettings.tsx:40`

## template

### Tables

- [x] `operation_templates` from collection `operation_templates` (4 fields, draft `operationTemplates` in migration/schema-draft.ts) `operation_api/src/modules/template/db/definitions/template.ts:3`

### Procedures

- [x] query `operationTemplates` → procedure `template.operationTemplates` (returns `[OperationTemplate]`) `operation_api/src/modules/template/graphql/schema.ts:13`
- [x] query `operationTemplateDetail` → procedure `template.operationTemplateDetail` (returns `OperationTemplate`) `operation_api/src/modules/template/graphql/schema.ts:13`
- [x] mutation `operationTemplateAdd` → procedure `template.operationTemplateAdd` (returns `OperationTemplate`) `operation_api/src/modules/template/graphql/schema.ts:18`
- [x] mutation `operationTemplateEdit` → procedure `template.operationTemplateEdit` (returns `OperationTemplate`) `operation_api/src/modules/template/graphql/schema.ts:18`
- [x] mutation `operationTemplateRemove` → procedure `template.operationTemplateRemove` (returns `JSON`) `operation_api/src/modules/template/graphql/schema.ts:18`

### Pages

- [x] `/operation/team/templates/:id` (TeamTemplatesPage) `operation_ui/src/modules/OperationSettings.tsx:55`
- [x] `/operation/team/templates/:id/template-new` (TemplateFormPage) `operation_ui/src/modules/OperationSettings.tsx:63`
- [x] `/operation/team/templates/:id/edit/:templateId` (TemplateFormPage) `operation_ui/src/modules/OperationSettings.tsx:67`

## triage

### Pages

- [x] `/operation/team/:teamId/triage` (TriagePage) `operation_ui/src/modules/OperationMain.tsx:50`
- [x] `/operation/team/:teamId/triage/:triageId` (TriagePage) `operation_ui/src/modules/OperationMain.tsx:51`
