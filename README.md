<img src="assets/icon.svg" width="64" height="64" alt="">

# kako-pomoci

Web app to coordinate help during an emergency: a public portal that shows donation points, shelters and volunteer needs, and a login-protected panel for coordinators and admins. Go API (Connect RPC), React SPA, PostgreSQL.

Licensed under the [BSD 2-Clause License](LICENSE).

## Development quick start

Needs [mise](https://mise.jdx.dev) (2026.11 or newer) and Docker or Podman.

```sh
mise install        # tools
mise run setup      # dependencies
mise run dev        # Postgres, API and Vite as mise daemons
mise daemons urls   # ports (each git worktree gets its own)
mise run dev:stop   # stop everything
```

Copy `.env.example` to `.env` for the Google OAuth secrets (optional).

## Tasks

| Task                                   | Does                                         |
| -------------------------------------- | -------------------------------------------- |
| `mise run gen`                         | generate Go and TS code from `proto/` (buf)  |
| `mise run gen:check`                   | fail if generated code is not current        |
| `mise run db:migrate` / `db:down`      | apply / roll back migrations (goose)         |
| `mise run db:new <name>` / `db:reset`  | new migration / reset the database           |
| `mise run fmt` / `fmt:check`           | format / check formatting                    |
| `mise run lint`                        | golangci-lint, buf lint, ESLint, tsc         |
| `mise run test`                        | Go unit and integration tests, Vitest        |
| `mise run check`                       | what CI checks                               |
| `mise run //backend:test:unit`         | one package task (also `//web:test`, ...)    |
| `mise run image`                       | build the container image `kako-pomoci:dev`  |
| `mise run e2e:up` / `e2e:down`         | start / remove the e2e stack (127.0.0.1:8080)|
| `mise run e2e`                         | Playwright suite against a running stack     |
| `mise run e2e:all`                     | `e2e:up`, `e2e`, `e2e:down` (also on failure)|

Run `mise tasks ls --all` for the full list.

## Testing

| Layer       | Command                                   | Notes                                                           |
| ----------- | ----------------------------------------- | --------------------------------------------------------------- |
| Go unit     | `mise run //backend:test:unit`            | `go test -race -short`, no Docker                               |
| Integration | `mise run //backend:test:integration`     | testcontainers with `postgres:18`, so Docker must run          |
| Web         | `mise run //web:test`                     | Vitest and Testing Library                                      |
| All of them | `mise run test`                           |                                                                 |
| End to end  | `mise run e2e:all`                        | builds the production image, starts it, runs Playwright, stops it |

The end-to-end suite (`e2e/`) runs Playwright against the real production image, started with the same `deploy/compose.yaml` that is used in production plus `e2e/compose.ci.yaml`. It has 13 scenarios, each on a desktop (Chromium) and a phone (Pixel 7) project. Tests that change data create their own uniquely named entities, so they run in parallel. Map tiles are blocked, so the suite needs no internet.

Install the browser once. Locally `playwright install chromium` is enough. On a CI runner or a fresh Linux machine add `--with-deps` (it installs system packages and needs root):

```sh
pnpm -C e2e exec playwright install chromium
# CI: pnpm -C e2e exec playwright install --with-deps chromium --only-shell
```

Run the suite step by step when you iterate:

```sh
mise run e2e:up                                   # build the image, start the stack, seed it
mise run e2e                                      # all tests (BASE_URL defaults to http://localhost:8080)
pnpm -C e2e exec playwright test 08 --project=desktop --headed   # one scenario
pnpm -C e2e exec playwright show-report           # open the last HTML report
mise run e2e:down                                 # remove the stack and its volumes
```

Locally the suite uses all CPU cores except two. The e2e stack sets `LOGIN_RATE_PER_MINUTE=1000`, because all test browsers share one IP address (the default is 5 logins a minute).

### CI and releases

`.github/workflows/ci.yml` runs on pull requests, on pushes to `main` and when it is called from `release.yml`. Jobs: `lint` (gen:check, buf, golangci-lint, ESLint, Prettier, tsc), `backend-unit`, `backend-integration`, `web`, and `e2e` (it needs the other four). The `e2e` job builds the image with Buildx and the GitHub Actions cache, starts the compose stack, runs Playwright and uploads `playwright-report` (30 days). On a failure it prints the stack logs.

To release, push a tag that starts with `v`:

```sh
git tag v0.1.0 && git push origin v0.1.0
```

`.github/workflows/release.yml` runs the whole CI first. When it passes, it pushes `ghcr.io/<owner>/kako-pomoci` with the tags `0.1.0`, `0.1`, `sha-<short>` and `latest`. Pre-release tags such as `v0.1.0-rc.1` get only `0.1.0-rc.1` and `sha-<short>`, not `0.1` or `latest`.

## Deployment

The image (`ghcr.io/<owner>/kako-pomoci`) holds the Go binary with the web app and the migrations. `deploy/compose.yaml` runs it with Postgres 18. Backups are not included: back up the `pgdata` volume yourself.

### Prerequisites

- Docker with Compose, on a server with a public DNS name for the app.
- An external Traefik (v3) with the Docker provider and `exposedByDefault=false`. It is not part of this compose file.
- A Docker network that Traefik and the app share (default name `traefik`): `docker network create traefik`.
- A Traefik TLS entry point (default `websecure`) and an ACME certificate resolver (default `letsencrypt`). The HTTP to HTTPS redirect belongs to that entry point.

### First start

```sh
cd deploy
cp .env.example .env     # set GHCR_OWNER, APP_HOST, POSTGRES_PASSWORD and the Traefik names
docker compose pull && docker compose up -d
docker compose exec app /kakopomoci user create --role admin --username NAME --email EMAIL
```

The last command reads the password from stdin (it asks for it on a terminal). Migrations run at every start (`serve --migrate`, with an advisory lock). The entry point, resolver and network names in `.env` must match the Traefik configuration. `TRUSTED_PROXY_CIDRS` must contain the Traefik container network, or client IPs in logs and rate limits are wrong.

### Google sign-in (optional)

1. In the Google Cloud console, create an OAuth client of type "Web application".
2. Add the authorized redirect URI `https://{APP_HOST}/auth/google/callback`.
3. Create `deploy/.env.app` with `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `OAUTH_STATE_SECRET` (at least 32 random characters), then `docker compose up -d`.

There is no self sign-up: a Google account can sign in only when a panel user with the same verified e-mail exists.

### Update and rollback

Set `APP_TAG` in `.env` to a version (or `latest`), then `docker compose pull && docker compose up -d`. To roll back, set `APP_TAG` to the previous version. Keep migrations backward compatible for one release.

### Local check of the image

`mise run e2e:up` builds `kako-pomoci:ci`, creates the `traefik` network if it is missing, starts the stack on `127.0.0.1:8080` and creates test users (`e2e-admin`, `e2e-coordinator`, password `e2e-password-123`). `mise run e2e:down` removes it. Set `CONTAINER_RUNTIME=podman` to use Podman.

The server serves the embedded web app when a real web build is embedded; `SERVE_SPA=true|false` overrides this. `backend/internal/webui/dist/` holds a committed placeholder page so that `go build` works without a web build.
