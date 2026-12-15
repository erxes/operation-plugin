import type express from 'express';

// What an area's public routes are (`src/public.ts` serves them): GitHub and Discord each bring
// their own.

/**
 * What a public route answers: a redirect, a short text for the person who followed it, or JSON
 * for a caller that reads it (Discord's interactions).
 */
export type Answer = { status: number; location?: string; text?: string; json?: unknown };

/** An area's routes by method and name (`GET oauth`): what each answers for the organisation. */
export type PublicRoutes = Record<
  string,
  (orgId: string, req: express.Request, body: string) => Promise<Answer>
>;

/** The query of the address core forwarded. */
export const queryOf = (req: express.Request) =>
  new URL(req.originalUrl, 'http://plugin').searchParams;
