import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { withOrg, type Tx } from '#/db/client.ts';
import { actionRuns } from '#/db/org.ts';
import { createProject, updateProject } from '#/modules/projects/projects.ts';
import { ProjectStatus } from '#/modules/projects/schemas.ts';
import { DateInput, Id, IdList, Priority } from '#/modules/shared.ts';
import { createTask, type Task, updateTask } from '#/modules/tasks/service.ts';
import { ACTIONS } from './manifest.ts';

// Core runs these for automations: `POST <api>/automations/actions/<type>`
// with `{ input, context }`. The answer is the step's output.

/** Automation inputs arrive as strings from templates; empty means not set. */
const blank = (value: unknown) => (value === '' || value === null ? undefined : value);

const optional = <T extends z.ZodType>(schema: T) => z.preprocess(blank, schema.optional());

/** A member field sends one id or a list; a single-member field takes the first. */
const OneMember = z.union([Id, z.array(Id).transform((list) => list[0])]);

/** A list of ids: an array, or text with the ids separated by commas. */
const Ids = z.preprocess(
  (value) =>
    typeof value === 'string'
      ? value
          .split(',')
          .map((part) => part.trim())
          .filter(Boolean)
      : value,
  IdList,
);

const TaskFields = z.object({
  statusId: optional(Id),
  description: optional(z.string().max(200_000)),
  priority: optional(z.coerce.number().pipe(Priority)),
  assigneeId: optional(OneMember),
  projectId: optional(Id),
  milestoneId: optional(Id),
  cycleId: optional(Id),
  tagIds: optional(Ids),
  estimatePoint: optional(z.coerce.number().int().min(0).max(1000)),
  startDate: optional(DateInput),
  targetDate: optional(DateInput),
});

const NewTask = TaskFields.extend({ name: z.string().trim().min(1).max(500), teamId: Id });

const TaskUpdate = TaskFields.extend({ taskId: Id, name: optional(z.string().trim().min(1)) });

const ProjectFields = z.object({
  description: optional(z.string().max(200_000)),
  status: optional(z.coerce.number().pipe(ProjectStatus)),
  priority: optional(z.coerce.number().pipe(Priority)),
  leadId: optional(OneMember),
  memberIds: optional(Ids),
  tagIds: optional(Ids),
  startDate: optional(DateInput),
  targetDate: optional(DateInput),
});

const NewProject = ProjectFields.extend({
  name: z.string().trim().min(1).max(500),
  teamIds: Ids.pipe(z.array(Id).min(1)),
});

const ProjectUpdate = ProjectFields.extend({
  projectId: Id,
  name: optional(z.string().trim().min(1)),
});

const Body = z.object({
  input: z.record(z.string(), z.unknown()).default({}),
  context: z
    .looseObject({ subject: z.object({ type: z.string(), id: z.string() }).nullish() })
    .default({}),
});

type Caller = { orgId: string; userId: string };

type Subject = z.infer<typeof Body>['context']['subject'];

const customerOf = (subject: Subject) =>
  subject?.type === 'customer'
    ? { customerId: subject.id }
    : subject?.type === 'company'
      ? { companyId: subject.id }
      : {};

/** What later steps can use from a task. */
const taskOutput = (task: Task) => ({
  taskId: task.id,
  number: task.number,
  name: task.name,
  teamId: task.teamId,
  statusId: task.statusId,
  statusType: task.statusType,
  projectId: task.projectId,
  milestoneId: task.milestoneId,
  assigneeId: task.assigneeId,
});

const projectOutput = (project: Awaited<ReturnType<typeof createProject>>) => ({
  projectId: project.id,
  name: project.name,
  teamIds: project.teamIds,
  status: project.status,
  priority: project.priority,
  leadId: project.leadId,
});

const HANDLERS: Record<
  string,
  (tx: Tx, caller: Caller, input: unknown, subject: Subject) => Promise<Record<string, unknown>>
> = {
  [ACTIONS.taskCreate]: async (tx, caller, input, subject) =>
    taskOutput(await createTask(tx, caller, { ...NewTask.parse(input), ...customerOf(subject) })),
  [ACTIONS.taskUpdate]: async (tx, caller, input) => {
    const { taskId, ...changes } = TaskUpdate.parse(input);

    return taskOutput(await updateTask(tx, caller, taskId, changes));
  },
  [ACTIONS.projectCreate]: async (tx, caller, input, subject) =>
    projectOutput(
      await createProject(tx, caller, { ...NewProject.parse(input), ...customerOf(subject) }),
    ),
  [ACTIONS.projectUpdate]: async (tx, caller, input) => {
    const { projectId, ...changes } = ProjectUpdate.parse(input);

    return projectOutput(await updateProject(tx, caller, projectId, changes));
  },
};

export const isAction = (type: string) => type in HANDLERS;

/**
 * Runs an action once per idempotency key: a retry gets the first answer,
 * and the record and its key commit together.
 */
export const runAction = (caller: Caller, type: string, key: string, body: unknown) =>
  withOrg(caller.orgId, async (tx) => {
    // A delivery beside this one waits here, then gets this one's answer.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`operation:action:${key}`}))`);

    const [done] = await tx
      .select({ output: actionRuns.output })
      .from(actionRuns)
      .where(eq(actionRuns.key, key));

    if (done) return done.output;

    const handler = HANDLERS[type];

    if (!handler) throw new Error(`No action ${type}`);

    const { input, context } = Body.parse(body);
    const output = await handler(tx, caller, input, context.subject);

    await tx.insert(actionRuns).values({ orgId: caller.orgId, key, type, output });

    return output;
  });
