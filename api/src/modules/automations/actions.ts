import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { ACTIONS } from '#/core.ts';
import { withOrg, type Tx } from '#/db/client.ts';
import { actionRuns } from '#/db/schema.ts';
import { createProject } from '#/modules/projects/projects.ts';
import { DateInput, Id, Priority } from '#/modules/shared.ts';
import { createTask } from '#/modules/tasks/service.ts';

// Core runs these for automations: `POST <api>/automations/actions/<type>`
// with `{ input, context }`. The answer is the step's output.

/** Automation inputs arrive as strings from templates; empty means not set. */
const blank = (value: unknown) => (value === '' ? undefined : value);

const optional = <T extends z.ZodType>(schema: T) => z.preprocess(blank, schema.optional());

const TaskAction = z.object({
  name: z.string().trim().min(1).max(500),
  teamId: Id,
  description: optional(z.string().max(200_000)),
  assigneeId: optional(z.union([Id, z.array(Id).transform((ids) => ids[0])])),
  priority: optional(z.coerce.number().pipe(Priority)),
  targetDate: optional(DateInput),
});

const ProjectAction = z.object({
  name: z.string().trim().min(1).max(500),
  teamId: Id,
  description: optional(z.string().max(200_000)),
  leadId: optional(z.union([Id, z.array(Id).transform((ids) => ids[0])])),
  targetDate: optional(DateInput),
});

const Body = z.object({
  input: z.record(z.string(), z.unknown()).default({}),
  context: z
    .object({ subject: z.object({ type: z.string(), id: z.string() }).nullish() })
    .passthrough()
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

const HANDLERS: Record<
  string,
  (tx: Tx, caller: Caller, input: unknown, subject: Subject) => Promise<Record<string, unknown>>
> = {
  [ACTIONS.taskCreate]: async (tx, caller, input, subject) => {
    const fields = TaskAction.parse(input);
    const task = await createTask(tx, caller, { ...fields, ...customerOf(subject) });

    return { taskId: task.id, number: task.number, name: task.name };
  },
  [ACTIONS.projectCreate]: async (tx, caller, input, subject) => {
    const { teamId, ...fields } = ProjectAction.parse(input);
    const project = await createProject(tx, caller, {
      ...fields,
      teamIds: [teamId],
      ...customerOf(subject),
    });

    return { projectId: project.id, name: project.name };
  },
};

export const isAction = (type: string) => type in HANDLERS;

/**
 * Runs an action once per idempotency key: a retry gets the first answer,
 * and the record and its key commit together.
 */
export const runAction = (caller: Caller, type: string, key: string, body: unknown) =>
  withOrg(caller.orgId, async (tx) => {
    const [done] = await tx
      .select({ output: actionRuns.output })
      .from(actionRuns)
      .where(and(eq(actionRuns.orgId, caller.orgId), eq(actionRuns.key, key)));

    if (done) return done.output;

    const handler = HANDLERS[type];

    if (!handler) throw new Error(`No action ${type}`);

    const { input, context } = Body.parse(body);
    const output = await handler(tx, caller, input, context.subject);

    await tx.insert(actionRuns).values({ orgId: caller.orgId, key, type, output });

    return output;
  });
