import { call } from '@orpc/server';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { JOBS } from '#/jobNames.ts';
import { router } from '#/router.ts';
import { createApp } from '#/server.ts';
import { as, memberOf, newOrg } from '#/test/helpers.ts';
import { fakeCore } from '#/test/session.ts';

const DAY = 86_400_000;

let base = '';
let server: ReturnType<ReturnType<typeof createApp>['listen']>;
let core: Awaited<ReturnType<typeof fakeCore>>;

beforeAll(async () => {
  core = await fakeCore();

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

/** A team whose active cycle ended two days ago. */
const pastCycle = async () => {
  const lead = memberOf(newOrg(), 'lead');
  const team = await call(router.teams.create, { name: 'Core', cycleEnabled: true }, as(lead));
  const now = Date.now();

  const cycle = await call(
    router.cycles.create,
    { teamId: team.id, startDate: new Date(now), endDate: new Date(now + 7 * DAY) },
    as(lead),
  );

  // An active cycle keeps a past start, so it can move wholly into the past.
  await call(
    router.cycles.update,
    { id: cycle.id, startDate: new Date(now - 9 * DAY), endDate: new Date(now - 2 * DAY) },
    as(lead),
  );

  const cycles = async () =>
    (await call(router.cycles.list, { teamId: team.id }, as(lead))).items.map((row) => [
      row.number,
      row.isActive,
      row.isCompleted,
    ]);

  return { lead, cycles };
};

const deliver = (name: string, delivery: { body: string; token: string }) =>
  fetch(`${base}/api/jobs/${name}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${delivery.token}`, 'content-type': 'application/json' },
    body: delivery.body,
  });

describe('core’s jobs', () => {
  it('runs the cycle check core sends, for the organisation it names, safe to repeat', async () => {
    const { lead, cycles } = await pastCycle();
    const other = await pastCycle();
    const delivery = await core.job(lead.orgId, JOBS.cyclesCheck);

    expect((await deliver(JOBS.cyclesCheck, delivery)).status).toBe(204);
    expect(await cycles()).toEqual([
      [2, true, false],
      [1, false, true],
    ]);

    // Core retries until it gets a 2xx; a second attempt changes nothing more.
    expect((await deliver(JOBS.cyclesCheck, delivery)).status).toBe(204);
    expect(await cycles()).toHaveLength(2);
    expect(await other.cycles()).toEqual([[1, true, false]]);
  });

  it('refuses a delivery whose body is not the one core signed', async () => {
    const { lead, cycles } = await pastCycle();
    const signed = await core.job(newOrg(), JOBS.cyclesCheck);

    const forged = {
      ...signed,
      body: signed.body.replace(/"orgId":"[^"]+"/, `"orgId":"${lead.orgId}"`),
    };

    expect((await deliver(JOBS.cyclesCheck, forged)).status).toBe(401);
    expect(await cycles()).toEqual([[1, true, false]]);
  });

  it('answers 500 for a job it doesn’t have, so core retries it', async () => {
    const delivery = await core.job(newOrg(), 'cycles.unknown');

    expect((await deliver('cycles.unknown', delivery)).status).toBe(500);
  });
});
