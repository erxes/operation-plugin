# Deploying the Operation plugin

CI (`.github/workflows/ci.yml`) runs on every pull request and every push to `main`:

| Job         | What it checks                                                                                                                                                                                     |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| static      | `vp run check`, migrations match the schema, applied migrations unchanged, no critical advisories (`pnpm audit --prod`), no Postgres port published by `docker-compose.yml`, then `pnpm build`     |
| integration | `pnpm check:rls` and every test on Postgres 18                                                                                                                                                     |
| images      | builds the image, fails on HIGH or CRITICAL vulnerabilities that have a fix (Trivy), starts this folder's stack (core's published images and the plugin), runs `smoke.sh` and core's tenancy check |
| e2e         | `e2e/*.spec.ts` in Chromium, light and dark, with axe, on the same stack and image                                                                                                                 |
| Check       | passes only when every job above passed; the one to require in branch protection                                                                                                                   |
| push        | on `main` only, after Check: pushes the tested image to Docker Hub as `sha-<12 chars>` and `main`; skipped with a notice until the repository has `DOCKERHUB_USERNAME` and `DOCKERHUB_TOKEN`       |

`deploy.yml` restarts the plugin on a server after a green CI run on `main` (or by
hand with an image tag), once the `production` environment is configured. It is
off until then.

## One server

```sh
deploy/make-secrets.sh
docker compose -f deploy/docker-compose.yml --env-file deploy/.env up -d
deploy/smoke.sh http://localhost:8080 http://localhost:3399
```

Set `APP_URL` to web's public address and `OPERATION_PUBLIC_URL` to the plugin's,
which browsers load the UI from. `UI_PORT` and `OPERATION_PORT` move the stack off
ports in use; a local e2e run then sets `E2E_BASE_URL` and `E2E_PLUGIN_URL` to match:

```sh
UI_PORT=8092 OPERATION_PORT=3392 APP_URL=http://localhost:8092 \
  docker compose -p operation-ci -f deploy/docker-compose.yml --env-file deploy/.env up -d
E2E_BASE_URL=http://localhost:8092 E2E_PLUGIN_URL=http://localhost:3392 pnpm e2e
```

Keep `deploy/.env` and `deploy/secrets` out of git and back them up. Without
`OPERATION_SECRETS_KEY` the stored GitHub App keys can't be read, and each
organisation must connect GitHub again.
