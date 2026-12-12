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

Run `mise tasks ls --all` for the full list.
