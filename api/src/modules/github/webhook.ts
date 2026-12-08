import { enqueueJob } from '@erxes/plugin-sdk';
import { verify } from '@octokit/webhooks-methods';
import { JOBS } from '#/jobNames.ts';
import { withOrg } from '#/db/client.ts';
import { liveSignal } from '#/db/core-functions.ts';
import { githubApps } from '#/db/github.ts';
import { parseDelivery } from './payloads.ts';
import type { Answer } from '#/modules/public.ts';
import { getApp } from './store.ts';

/** A webhook's headers, as Express gives them. */
type Headers = Record<string, string | string[] | undefined>;

const header = (headers: Headers, name: string) => {
  const value = headers[name];

  return typeof value === 'string' ? value : '';
};

const parseJson = (body: string): unknown => {
  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
};

/**
 * `POST /github/webhook`: a delivery from the organisation's app. Anyone can call the address, so
 * only one signed with the app's own secret counts. It is queued as a job (by its delivery id, so a
 * redelivery while it waits is the same job) and answered at once; the job acts on it.
 */
export const receiveWebhook = async (
  orgId: string,
  headers: Headers,
  body: string,
): Promise<Answer> => {
  const app = await withOrg(orgId, getApp);

  if (!app) return { status: 404, text: 'GitHub is not connected to this organisation.' };

  const signature = header(headers, 'x-hub-signature-256');

  const signed = signature
    ? await verify(app.webhookSecret, body, signature).catch(() => false)
    : false;

  if (!signed) return { status: 401, text: 'The signature does not match.' };

  const event = header(headers, 'x-github-event');
  const delivery = parseDelivery(event, parseJson(body));

  await withOrg(orgId, async (tx) => {
    await tx.update(githubApps).set({ lastEventAt: new Date() });

    if (delivery) {
      await enqueueJob(tx, {
        orgId,
        name: JOBS.githubEvent,
        payload: delivery,
        dedupeKey: header(headers, 'x-github-delivery') || undefined,
      });
    }

    // The settings page shows when GitHub last reached the organisation.
    if (event === 'ping' || event === 'installation') await liveSignal(tx, orgId, 'github');
  });

  return { status: 202, text: delivery ? 'queued' : 'ignored' };
};
