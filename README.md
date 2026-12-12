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

Run `mise tasks ls --all` for the full list.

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
