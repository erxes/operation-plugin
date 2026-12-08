import { call } from '@orpc/server';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { STATUS_TYPES } from '#/db/schema.ts';
import { router } from '#/router.ts';
import { COMPANY, type DiscordWorld, discordWorld } from '#/test/discordFlow.ts';
import { type Answered, click, slash, UPDATES } from '#/test/discordInteractions.ts';
import { as } from '#/test/helpers.ts';

let world: DiscordWorld;

beforeAll(async () => {
  world = await discordWorld();
});

afterAll(() => {
  world.server.close();
});

const Page = z.object({
  flags: z.number(),
  embeds: z.array(
    z.object({
      title: z.string(),
      description: z.string(),
      footer: z.object({ text: z.string() }),
    }),
  ),
  components: z.array(
    z.object({
      components: z.array(
        z.object({ label: z.string(), custom_id: z.string(), disabled: z.boolean() }),
      ),
    }),
  ),
});

const pageOf = (answer: Answered | null) => {
  const page = Page.parse(answer?.data);
  const [embed] = page.embeds;
  const buttons = page.components[0]?.components ?? [];

  return {
    flags: page.flags,
    title: embed?.title,
    lines: embed?.description.split('\n') ?? [],
    footer: embed?.footer.text,
    buttons: Object.fromEntries(buttons.map((button) => [button.label, button])),
  };
};

/** A customer channel whose company has 12 open tasks, one done, and a request. */
const company = async () => {
  const org = await world.withCustomers();
  const admin = as(org.admin);

  for (let index = 1; index <= 13; index += 1) {
    await call(
      router.tasks.create,
      { teamId: org.team.id, name: `Task ${index}`, companyId: COMPANY.id },
      admin,
    );
  }

  const [done] = await call(
    router.statuses.list,
    { teamId: org.team.id, type: STATUS_TYPES.completed },
    admin,
  );

  const list = await call(router.tasks.list, { teamId: org.team.id, sort: 'created' }, admin);
  const first = list.items.find((task) => task.name === 'Task 1');

  await call(router.tasks.update, { id: first?.id ?? '', statusId: done?.id }, admin);
  await call(
    router.triages.create,
    { teamId: org.team.id, name: 'A request', companyId: COMPANY.id },
    admin,
  );
  await call(router.tasks.create, { teamId: org.team.id, name: 'Not theirs' }, admin);

  return org;
};

describe('/tasks', () => {
  it("lists the company's open records privately, ten a page, last updated first", async () => {
    const { orgId } = await company();

    const first = pageOf((await world.interact(orgId, slash(UPDATES, 'tasks'))).answer);

    expect(first).toMatchObject({
      flags: 64,
      title: '#updates · Open tasks (13)',
      footer: 'Page 1 of 2',
    });
    expect(first.lines).toHaveLength(10);
    expect(first.lines[0]).toBe('`Request #1` A request — Waiting for review');
    expect(first.lines.join('\n')).not.toContain('Not theirs');
    expect(first.buttons.Open?.disabled).toBe(true);
    expect(first.buttons.Previous?.disabled).toBe(true);
    expect(first.buttons.Next?.disabled).toBe(false);

    const next = await world.interact(orgId, click(UPDATES, first.buttons.Next?.custom_id ?? ''));

    expect(next.answer?.type).toBe(7);

    const second = pageOf(next.answer);

    expect(second.footer).toBe('Page 2 of 2');
    expect(second.lines).toHaveLength(3);
    expect(second.buttons.Next?.disabled).toBe(true);
    expect(second.lines.join('\n')).not.toContain('Task 1 ');

    const all = pageOf(
      (await world.interact(orgId, click(UPDATES, first.buttons.All?.custom_id ?? ''))).answer,
    );

    expect(all).toMatchObject({ title: '#updates · All tasks (14)', footer: 'Page 1 of 2' });
  });

  it('refuses a button it did not make', async () => {
    const { orgId } = await world.withCustomers();

    const { answer } = await world.interact(orgId, click(UPDATES, 'operation:tasks:next:open:x'));

    expect(answer?.data).toMatchObject({ content: 'This button is not supported.', flags: 64 });
  });
});
