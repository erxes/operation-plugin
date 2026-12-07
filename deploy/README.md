# Deploying the Operation plugin

CI (`.github/workflows/ci.yml`) calls erxes core's `plugin-ci.yml` on every pull request and every
push to `main`. It runs `vp run check`, the migration checks, `pnpm audit --prod`, `pnpm check:rls`
and the tests, builds the image and scans it with Trivy, then starts this folder's stack twice: one
runs `smoke.sh` and core's tenancy check, the other the daily flows in `e2e/`. `Check` passes only
when every job passed and is the one to require. On `main` the tested image then goes to Docker Hub
as `sha-<12 chars>` and `main`.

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
