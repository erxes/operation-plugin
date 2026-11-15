import type { RouterClient } from '@orpc/server';
import { activityProcedures } from '#/modules/activities/activities.ts';
import { cycleProcedures } from '#/modules/cycles/cycles.ts';
import { milestoneProcedures } from '#/modules/milestones/milestones.ts';
import { noteProcedures } from '#/modules/notes/notes.ts';
import { projectProcedures } from '#/modules/projects/projects.ts';
import { settingsProcedures } from '#/modules/settings/settings.ts';
import { statusProcedures } from '#/modules/statuses/statuses.ts';
import { tagProcedures } from '#/modules/tags/tags.ts';
import { taskProcedures } from '#/modules/tasks/tasks.ts';
import { teamProcedures } from '#/modules/teams/teams.ts';
import { templateProcedures } from '#/modules/templates/templates.ts';
import { triageProcedures } from '#/modules/triages/triages.ts';
import { account } from '#/modules/workspace/account.ts';
import { contactProcedures } from '#/modules/workspace/contacts.ts';
import { members } from '#/modules/workspace/members.ts';

/** Every procedure, served at `/api/rpc/<group>/<name>`. */
export const router = {
  teams: teamProcedures,
  statuses: statusProcedures,
  tasks: taskProcedures,
  triages: triageProcedures,
  projects: projectProcedures,
  milestones: milestoneProcedures,
  cycles: cycleProcedures,
  notes: noteProcedures,
  activities: activityProcedures,
  templates: templateProcedures,
  tags: tagProcedures,
  settings: settingsProcedures,
  members,
  contacts: contactProcedures,
  account,
};

/** The typed client the UI builds (`ui/src/orpc.ts`). */
export type Client = RouterClient<typeof router>;
