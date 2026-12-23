import type { RouterClient } from '@orpc/server';
import { cycleProcedures } from '#/modules/cycles/cycles.ts';
import { githubProcedures } from '#/modules/github/github.ts';
import { milestoneProcedures } from '#/modules/milestones/milestones.ts';
import { initiativeProcedures } from '#/modules/initiatives/initiatives.ts';
import { projectProcedures } from '#/modules/projects/projects.ts';
import { projectTransferProcedures } from '#/modules/projects/transfer.ts';
import { projectUpdateProcedures } from '#/modules/projects/updates.ts';
import { settingsProcedures } from '#/modules/settings/settings.ts';
import { statusProcedures } from '#/modules/statuses/statuses.ts';
import { tagProcedures } from '#/modules/tags/tags.ts';
import { archiveProcedures } from '#/modules/tasks/archive.ts';
import { familyProcedures } from '#/modules/tasks/family.ts';
import { lookupProcedures } from '#/modules/tasks/lookup.ts';
import { listProcedures } from '#/modules/tasks/list.ts';
import { orderProcedures } from '#/modules/tasks/order.ts';
import { relationProcedures } from '#/modules/tasks/relations.ts';
import { insightsProcedures } from '#/modules/tasks/insights.ts';
import { repeatProcedures } from '#/modules/tasks/repeat.ts';
import { taskScheduleProcedures } from '#/modules/tasks/schedule.ts';
import { subscriberProcedures } from '#/modules/tasks/subscribers.ts';
import { taskProcedures } from '#/modules/tasks/tasks.ts';
import { taskTransferProcedures } from '#/modules/tasks/transfer.ts';
import { triageProcedures } from '#/modules/tasks/triage.ts';
import { teamProcedures } from '#/modules/teams/teams.ts';
import { templateProcedures } from '#/modules/templates/templates.ts';
import { timeReportProcedures } from '#/modules/time/report.ts';
import { timeProcedures } from '#/modules/time/time.ts';

/** Every procedure, served at `/api/rpc/<group>/<name>`. */
export const router = {
  teams: teamProcedures,
  statuses: statusProcedures,
  tasks: {
    ...listProcedures,
    ...taskProcedures,
    ...orderProcedures,
    ...taskScheduleProcedures,
    ...taskTransferProcedures,
    ...familyProcedures,
    ...lookupProcedures,
    ...relationProcedures,
    ...repeatProcedures,
    ...insightsProcedures,
    ...subscriberProcedures,
    ...archiveProcedures,
    ...triageProcedures,
  },
  initiatives: initiativeProcedures,
  projects: { ...projectProcedures, ...projectTransferProcedures, ...projectUpdateProcedures },
  milestones: milestoneProcedures,
  cycles: cycleProcedures,
  time: { ...timeProcedures, ...timeReportProcedures },
  templates: templateProcedures,
  tags: tagProcedures,
  settings: settingsProcedures,
  github: githubProcedures,
};

/** The typed client the UI builds (`ui/src/orpc.ts`). */
export type Client = RouterClient<typeof router>;
