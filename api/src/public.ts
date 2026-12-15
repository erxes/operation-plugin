import { verifyPublicCall } from '@erxes/plugin-sdk';
import type express from 'express';
import { config, PLUGIN } from '#/config.ts';
import { logger } from '#/logger.ts';
import { discordRoutes } from '#/modules/discord/public.ts';
import { githubRoutes } from '#/modules/github/public.ts';
import type { Answer, PublicRoutes } from '#/modules/public.ts';

/** Each area the manifest's `publicPaths` names, with its own routes. */
const AREAS: Record<string, PublicRoutes> = { github: githubRoutes, discord: discordRoutes };

const send = (res: express.Response, answer: Answer) => {
  if (answer.location) {
    res.redirect(answer.status, answer.location);

    return;
  }

  if (answer.json !== undefined) {
    res.status(answer.status).json(answer.json);

    return;
  }

  res
    .status(answer.status)
    .type('text/plain')
    .send(answer.text ?? '');
};

/**
 * `/api/public/<area>/<route>`: GitHub and Discord, forwarded by core at the organisation's own
 * address. Core's token names the organisation and signs the body; the caller is still anyone,
 * so each route checks what it is sent (a webhook's signature, a one-time state).
 */
export const publicCall = async (
  req: express.Request<{ path: string[] }>,
  res: express.Response,
) => {
  const body = typeof req.body === 'string' ? req.body : '';

  const call = await verifyPublicCall(req.headers.authorization, body, {
    coreUrl: config.coreUrl,
    plugin: PLUGIN,
  }).catch(() => null);

  if (!call) {
    res.status(401).type('text/plain').send('Only core forwards these');

    return;
  }

  const [area = '', name] = req.params.path;
  const route = Object.hasOwn(AREAS, area) ? AREAS[area]?.[`${req.method} ${name}`] : undefined;

  if (!route) {
    res.status(404).type('text/plain').send('No such route');

    return;
  }

  try {
    send(res, await route(call.orgId, req, body));
  } catch (error) {
    logger.error({ err: error, orgId: call.orgId, area, path: req.path }, 'public call failed');
    res.status(500).type('text/plain').send('Operation could not finish this. Try again.');
  }
};
