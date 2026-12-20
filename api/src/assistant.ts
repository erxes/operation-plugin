import type { PluginAssistantSkill } from '@erxes/core-contract';
import type { z } from 'zod';

type Skill = z.input<typeof PluginAssistantSkill>;

export const ASSISTANT_SKILLS = [
  {
    name: 'file-task',
    description:
      'Create a task in the right team and status, with its assignee, project, cycle and dates',
    instructions: `1. \`operation:teams.list\` (\`mine: true\` for the member's own teams). Match the member's words to one team; ask when two fit.
2. Leave \`statusId\` out to start in the team's first to-do status, or pick one from \`operation:statuses.list\` for that team. Status types: 1 started, 2 unstarted, 3 backlog, 4 completed, 5 cancelled, 6 triage (requests waiting).
3. An assignee is a team member's user id from \`operation:teams.members\`. Set one only when the member names someone.
4. \`projectId\` from \`operation:projects.list\`, \`cycleId\` from \`operation:cycles.open\`, both for the same team. Priority: 0 none, 1 urgent, 2 high, 3 medium, 4 low.
5. \`operation:tasks.create\` with \`teamId\` and \`name\`. \`startDate\` and \`targetDate\` are ISO date-times; the start can't be after the target.
6. To find a task, \`operation:tasks.list\` with \`search\` (its name) or \`mine: 'assigned'\`. To change one, \`operation:tasks.update\` with its \`id\`; many at once, \`operation:tasks.updateMany\`.`,
  },
  {
    name: 'triage',
    description:
      'Send a request to a team through triage, or accept or decline the requests waiting',
    instructions: `1. Only teams that take triage get requests: \`operation:teams.list\` with \`triageEnabled: true\`.
2. To send one, \`operation:tasks.request\` with \`teamId\` and \`name\`: a task in the team's Triage status, numbered with its tasks. The team's members are notified.
3. To review, \`operation:tasks.triage\` for the team, then \`operation:tasks.get\` to read one before you decide.
4. Accept with \`operation:tasks.accept\`: the task keeps its number and moves to \`statusId\` (from \`operation:statuses.list\`) or the team's first status of \`statusType\`, backlog by default.
5. Decline with \`operation:tasks.decline\` and a \`reason\` (the task is cancelled), or \`operation:tasks.markDuplicate\` with the \`taskId\` it repeats. Accept or decline only when the member says so.`,
  },
  {
    name: 'run-cycle',
    description: "Plan a team's cycle, put tasks in it, follow its progress and end it",
    instructions: `1. The team must use cycles (\`cycleEnabled\` on \`operation:teams.get\`); \`operation:teams.update\` turns it on only when the member asks.
2. \`operation:cycles.list\` for the team first: the active cycle is first. Cycles of a team can't overlap.
3. \`operation:cycles.create\` with \`teamId\`, \`startDate\` and \`endDate\` as ISO date-times, starting today or later. One that starts today goes active when the team has none; \`operation:cycles.start\` starts one now.
4. Put tasks in with \`operation:tasks.updateMany\` (\`ids\`, \`changes: { cycleId }\`); all must be in the cycle's team.
5. \`operation:cycles.progress\` gives scope, started and completed by assignee and project, with a daily chart.
6. Cycles end on their day by themselves. \`operation:cycles.end\` ends one early: its open tasks move to the next cycle. Do it only when the member says so.`,
  },
  {
    name: 'plan-project',
    description: 'Start a project across teams, split it into milestones and follow its progress',
    instructions: `1. \`operation:projects.list\` with a search first, so you don't start a second project for the same work.
2. \`operation:projects.create\` with \`name\` and \`teamIds\` (from \`operation:teams.list\`). Add \`leadId\`, \`memberIds\` (team member user ids), \`startDate\` and \`targetDate\` (ISO date-times) when the member gives them. \`convertedFromId\` turns an existing task into the project.
3. Milestones: \`operation:milestones.create\` with \`projectId\`, \`name\` and an optional \`targetDate\`.
4. Tasks join it with \`projectId\` (and \`milestoneId\`) on \`operation:tasks.create\` or \`operation:tasks.updateMany\`; the task's team must be one of the project's.
5. \`operation:projects.progress\` and \`operation:milestones.progress\` count its tasks by status; \`operation:projects.chart\` shows them over time.`,
  },
] satisfies Skill[];
