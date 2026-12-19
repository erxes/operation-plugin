import { call } from '@orpc/server';
import { describe, expect, it } from 'vite-plus/test';
import { TIMELINES } from '#/core.ts';
import { EVENTS } from '#/events.ts';
import { STATUS_TYPES } from '#/db/schema.ts';
import { router } from '#/router.ts';
import { as, eventsOf, memberOf, newOrg } from '#/test/helpers.ts';

const setup = async () => {
  const orgId = newOrg();
  const lead = memberOf(orgId, 'lead');
  const team = await call(router.teams.create, { name: 'Platform', memberIds: ['dev'] }, as(lead));
  const statuses = await call(router.statuses.list, { teamId: team.id }, as(lead));

  const statusOf = (type: number) => {
    const status = statuses.find((candidate) => candidate.type === type);

    if (!status) throw new Error(`no status of type ${type}`);

    return status;
  };

  return { orgId, lead, team, statusOf };
};

// What happens to a task goes on its timeline in core, and some of it on its customer's.
describe('task timeline', () => {
  it('puts a task about a customer on that customer’s timeline', async () => {
    const { orgId, lead, team } = await setup();

    await call(
      router.tasks.create,
      { teamId: team.id, name: 'Call back', customerId: 'cust-1' },
      as(lead),
    );

    const [created] = await eventsOf(orgId, EVENTS.taskCreated);

    expect(created).toMatchObject({
      subject_type: 'customer',
      subject_id: 'cust-1',
      summary: 'Task Call back created',
    });
  });

  it('puts status changes and completion on the task’s timeline', async () => {
    const { orgId, lead, team, statusOf } = await setup();
    const task = await call(router.tasks.create, { teamId: team.id, name: 'Ship it' }, as(lead));
    const started = statusOf(STATUS_TYPES.started);
    const done = statusOf(STATUS_TYPES.completed);

    await call(router.tasks.update, { id: task.id, statusId: started.id }, as(lead));
    const finished = await call(router.tasks.update, { id: task.id, statusId: done.id }, as(lead));

    expect(finished).toMatchObject({ statusType: STATUS_TYPES.completed });
    expect(finished.statusChangedAt).toBeInstanceOf(Date);
    expect((await eventsOf(orgId, EVENTS.taskCompleted)).length).toBe(1);

    const moves = await eventsOf(orgId, EVENTS.taskStatusChanged);

    expect(moves.map((event) => [event.summary, event.entity_type, event.entity_id])).toEqual([
      [
        `Ship it moved from ${statusOf(STATUS_TYPES.unstarted).name} to ${started.name}`,
        TIMELINES.task,
        task.id,
      ],
      [`Ship it moved from ${started.name} to ${done.name}`, TIMELINES.task, task.id],
    ]);
    expect(moves[1]?.payload).toMatchObject({ taskId: task.id, previousStatusId: started.id });
  });

  it('tells each changed field, and links a new customer on their timeline', async () => {
    const { orgId, lead, team } = await setup();
    const task = await call(router.tasks.create, { teamId: team.id, name: 'Draft' }, as(lead));

    await call(
      router.tasks.update,
      { id: task.id, name: 'Final', priority: 2, companyId: 'co-1', assigneeId: 'dev' },
      as(lead),
    );
    await call(router.tasks.update, { id: task.id, assigneeId: null }, as(lead));

    const timeline = (await eventsOf(orgId))
      .filter((event) => event.entity_id === task.id)
      .slice(1);

    expect(timeline.map((event) => [event.type, event.summary])).toEqual([
      [EVENTS.taskChanged, 'Renamed Draft to Final'],
      [EVENTS.taskChanged, 'Changed the priority of Final'],
      [EVENTS.taskChanged, 'Changed the company of Final'],
      [EVENTS.taskLinked, 'Linked a company to Final'],
      [EVENTS.taskAssigned, 'Assigned Final'],
      [EVENTS.taskUnassigned, 'Unassigned Final'],
    ]);
    expect(timeline[3]).toMatchObject({ subject_type: 'company', subject_id: 'co-1' });
    expect(timeline[4]?.notify?.userIds).toEqual(['dev']);
  });

  it('names the agent key on what an agent did for a member, and none on what the member did', async () => {
    const { orgId, lead, team, statusOf } = await setup();
    const agent = { ...lead, agentKeyId: 'key-helper' };
    const earlier = (await eventsOf(orgId)).length;

    const task = await call(router.tasks.create, { teamId: team.id, name: 'Triage' }, as(agent));

    await call(
      router.tasks.update,
      { id: task.id, statusId: statusOf(STATUS_TYPES.completed).id },
      as(agent),
    );

    const byAgent = (await eventsOf(orgId)).slice(earlier);

    await call(router.tasks.create, { teamId: team.id, name: 'Review' }, as(lead));

    const [, byPerson] = await eventsOf(orgId, EVENTS.taskCreated);

    expect(byAgent.map((event) => [event.type, event.actor_user_id, event.agent_key_id])).toEqual([
      [EVENTS.taskCreated, 'lead', 'key-helper'],
      [EVENTS.taskStatusChanged, 'lead', 'key-helper'],
      [EVENTS.taskCompleted, 'lead', 'key-helper'],
      [EVENTS.teamWorkCompleted, 'lead', 'key-helper'],
    ]);
    expect(byPerson).toMatchObject({ actor_user_id: 'lead', agent_key_id: null });
  });
});
