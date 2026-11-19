import { generateKeyPairSync } from 'node:crypto';
import { sign } from '@octokit/webhooks-methods';
import { z } from 'zod';
import { config } from '#/config.ts';
import { onFetch } from './session.ts';

// A stand-in for GitHub's REST API, answering the calls Operation makes, with a real RSA key so
// the app's JWT signs as it would. Tests read `calls` to see what Operation sent.

const { privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs1', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});

export const WEBHOOK_SECRET = 'test-webhook-secret';

export type FakeIssue = {
  number: number;
  title: string;
  body: string | null;
  state: 'open' | 'closed';
  state_reason: string | null;
  html_url: string;
  updated_at: string;
  user: { login: string; avatar_url: string };
};

type Call = { method: string; path: string; body: Record<string, unknown> };

/** The repositories the fake installation reaches. */
export const REPOS = [
  { id: 501, full_name: 'acme/web', private: false },
  { id: 502, full_name: 'acme/api', private: true },
];

const person = { login: 'octocat', avatar_url: 'https://avatars.example/octocat' };

let clock = Date.parse('2026-11-19T10:00:00Z');

/** A GitHub timestamp later than every one before it. */
export const tick = () => {
  clock += 1000;

  return new Date(clock).toISOString();
};

const json = (body: unknown, status = 200) => Response.json(body, { status });

const Body = z.record(z.string(), z.unknown());

const bodyOf = async (request: Request) => {
  const text = await request.text();

  return text ? Body.parse(JSON.parse(text)) : {};
};

const missing = () => json({ message: 'Not Found' }, 404);

/** What the fake GitHub holds: its issues by `repo#number`, and its installations. */
type Store = { issues: Map<string, FakeIssue>; installations: Set<number>; next: number };

type Handler = (match: string[], body: Record<string, unknown>, store: Store) => Response;

/** A new issue in `repo`, as GitHub numbers and keeps it. */
const newIssue = (
  store: Store,
  repo: string,
  fields: Pick<FakeIssue, 'title' | 'body' | 'user'>,
) => {
  store.next += 1;

  const issue: FakeIssue = {
    ...fields,
    number: store.next,
    state: 'open',
    state_reason: null,
    html_url: `https://github.com/${repo}/issues/${store.next}`,
    updated_at: tick(),
  };

  store.issues.set(`${repo}#${issue.number}`, issue);

  return issue;
};

const conversion: Handler = ([code]) =>
  code === 'bad'
    ? missing()
    : json(
        {
          id: 9001,
          slug: 'acme-operation',
          name: 'acme Operation',
          owner: { login: 'acme', avatar_url: 'https://avatars.example/acme' },
          html_url: 'https://github.com/apps/acme-operation',
          pem: privateKey,
          webhook_secret: WEBHOOK_SECRET,
          client_id: 'Iv1.test',
          client_secret: 'client-secret',
        },
        201,
      );

const accessToken: Handler = () =>
  json(
    {
      token: 'ghs_test',
      expires_at: new Date(Date.now() + 3_600_000).toISOString(),
      permissions: {},
      repository_selection: 'all',
    },
    201,
  );

const installation: Handler = ([id], _body, store) =>
  store.installations.has(Number(id))
    ? json({
        id: Number(id),
        account: { login: 'acme', avatar_url: 'https://avatars.example/acme' },
        repository_selection: 'selected',
      })
    : missing();

const repository: Handler = ([name]) => {
  const repo = REPOS.find((candidate) => candidate.full_name === name);

  return repo ? json(repo) : missing();
};

const createIssue: Handler = ([repo = ''], body, store) =>
  json(
    newIssue(store, repo, {
      title: String(body.title),
      body: typeof body.body === 'string' ? body.body : null,
      user: { login: 'acme-operation[bot]', avatar_url: 'https://avatars.example/bot' },
    }),
    201,
  );

const updateIssue: Handler = ([repo = '', number], body, store) => {
  const issue = store.issues.get(`${repo}#${number}`);

  if (!issue) return missing();

  Object.assign(issue, body, { updated_at: tick() });

  if (body.state === 'open') issue.state_reason = null;

  return json(issue);
};

const getIssue: Handler = ([repo = '', number], _body, store) => {
  const issue = store.issues.get(`${repo}#${number}`);

  return issue
    ? json({ ...issue, body_html: issue.body ? `<p>${issue.body}</p>` : null })
    : missing();
};

/** A repository's issues, newest first; Operation filters them by their link back to the task. */
const listIssues: Handler = ([repo = ''], _body, store) =>
  json(
    [...store.issues.entries()]
      .filter(([key]) => key.startsWith(`${repo}#`))
      .map(([, issue]) => issue)
      .toReversed(),
  );

const getPull: Handler = ([repo = '', number]) =>
  json({
    number: Number(number),
    title: 'Faster sign-in',
    html_url: `https://github.com/${repo}/pull/${number}`,
    state: 'open',
    draft: true,
    merged_at: null,
    updated_at: tick(),
    user: person,
    head: { ref: 'faster-sign-in' },
  });

const REPO = '([\\w.-]+\\/[\\w.-]+)';

const ROUTES: [string, RegExp, Handler][] = [
  ['POST', /^\/app-manifests\/(\w+)\/conversions$/, conversion],
  ['POST', /^\/app\/installations\/(\d+)\/access_tokens$/, accessToken],
  ['GET', /^\/app\/installations\/(\d+)$/, installation],
  ['DELETE', /^\/app\/installations\/(\d+)$/, () => new Response(null, { status: 204 })],
  [
    'GET',
    /^\/installation\/repositories$/,
    () => json({ total_count: REPOS.length, repositories: REPOS }),
  ],
  ['GET', new RegExp(`^/repos/${REPO}$`), repository],
  ['POST', new RegExp(`^/repos/${REPO}/issues$`), createIssue],
  ['GET', new RegExp(`^/repos/${REPO}/issues$`), listIssues],
  ['PATCH', new RegExp(`^/repos/${REPO}/issues/(\\d+)$`), updateIssue],
  ['GET', new RegExp(`^/repos/${REPO}/issues/(\\d+)$`), getIssue],
  ['GET', new RegExp(`^/repos/${REPO}/pulls/(\\d+)$`), getPull],
];

/** GitHub with app 9001 (`acme-operation`), installed as 77 on `acme`. */
export const fakeGitHub = () => {
  const calls: Call[] = [];
  const store: Store = { issues: new Map(), installations: new Set([77]), next: 100 };

  onFetch(async (request) => {
    if (!request.url.startsWith(config.githubApiUrl)) return undefined;

    const path = new URL(request.url).pathname;

    const route = ROUTES.find(
      ([method, pattern]) => method === request.method && pattern.test(path),
    );

    if (!route) return json({ message: `No fake for ${request.method} ${path}` }, 501);

    const body = await bodyOf(request);

    calls.push({ method: request.method, path, body });

    return route[2](route[1].exec(path)?.slice(1) ?? [], body, store);
  });

  return {
    calls,
    issueOf: (repo: string, number: number) => store.issues.get(`${repo}#${number}`),
    /** Every issue titled `title`, in the order GitHub numbered them. */
    issuesTitled: (title: string) =>
      [...store.issues.values()].filter((issue) => issue.title === title),
    /** An issue a person opened on GitHub. */
    openIssue: (repo: string, title: string, body: string | null = null) =>
      newIssue(store, repo, { title, body, user: person }),
  };
};

/** The `X-Hub-Signature-256` GitHub sends with `body`. */
export const signature = (body: string, secret = WEBHOOK_SECRET) => sign(secret, body);
