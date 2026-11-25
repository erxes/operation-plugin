import { PERMISSIONS_EXTENSION, READS_EXTENSION } from '@erxes/core-contract';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { PERMISSIONS } from '#/core.ts';
import { createApp } from '#/server.ts';
import { newOrg } from '#/test/helpers.ts';
import { fakeCore } from '#/test/session.ts';

const Operation = z.object({
  operationId: z.string(),
  summary: z.string().optional(),
  [READS_EXTENSION]: z.literal(true).optional(),
  [PERMISSIONS_EXTENSION]: z.array(z.string()).optional(),
});

const MemberDoc = z.object({
  paths: z.record(z.string(), z.object({ post: Operation.optional(), get: Operation.optional() })),
});

const Created = z.object({ id: z.string(), startDate: z.string(), endDate: z.string() });

let base = '';
let server: ReturnType<ReturnType<typeof createApp>['listen']>;
let session: Awaited<ReturnType<typeof fakeCore>>['session'];

beforeAll(async () => {
  session = (await fakeCore()).session;

  await new Promise<void>((resolve) => {
    server = createApp().listen(0, () => resolve());
  });

  const address = server.address();

  if (!address || typeof address === 'string') throw new Error('not listening on a port');

  base = `http://127.0.0.1:${address.port}`;
});

afterAll(() => {
  server.close();
});

const operations = async () => {
  const doc = MemberDoc.parse(await (await fetch(`${base}/api/openapi/member.json`)).json());

  return Object.values(doc.paths).flatMap((item) => [item.post, item.get].filter((op) => !!op));
};

const operation = async (id: string) => (await operations()).find((op) => op.operationId === id);

const post = (token: string, path: string, body: unknown) =>
  fetch(`${base}/api/v1${path}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

const DAY = 86_400_000;

describe('the assistant calls the member routes', () => {
  it('creates a cycle from ISO date-times sent as JSON', async () => {
    const token = await session(newOrg(), 'user-1', [
      PERMISSIONS.teamCreate,
      PERMISSIONS.cycleManage,
    ]);

    const team = z
      .object({ id: z.string() })
      .parse(
        await (await post(token, '/teams/create', { name: 'Core', cycleEnabled: true })).json(),
      );

    const startDate = new Date(Date.now() + DAY).toISOString();
    const endDate = new Date(Date.now() + 15 * DAY).toISOString();
    const response = await post(token, '/cycles/create', { teamId: team.id, startDate, endDate });

    expect(response.status).toBe(200);
    expect(Created.parse(await response.json())).toMatchObject({ startDate, endDate });
  });

  it('lists teams as a read and creates a cycle as a write, each with its permission', async () => {
    expect(await operation('teams.list')).toMatchObject({
      [READS_EXTENSION]: true,
      [PERMISSIONS_EXTENSION]: [PERMISSIONS.teamView],
    });

    const create = await operation('cycles.create');

    expect(create?.[READS_EXTENSION]).toBeUndefined();
    expect(create?.[PERMISSIONS_EXTENSION]).toEqual([PERMISSIONS.cycleManage]);
  });

  it('says what every route does', async () => {
    const unsaid = (await operations())
      .filter((op) => !op.summary?.trim())
      .map((op) => op.operationId);

    expect(unsaid).toEqual([]);
  });
});
