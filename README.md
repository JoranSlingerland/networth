# Networth

Self-hosted net worth tracker that replaces the Vermogen tracker V3 Google Sheet. See [PLAN.md](PLAN.md) for scope, data model and roadmap.

## Layout

```
apps/web/        Vite + React + Tailwind frontend (shadcn-ready, `@/` alias)
apps/api/        Hono API, Drizzle schema and migrations (SQLite via libSQL)
packages/core/   zod schemas, money (integer cents) and month helpers, later the return maths
nginx/           nginx template and security headers for the web image
Dockerfile       two targets: `api`, and `web` (the default)
scripts/         release.mjs
```

## Develop

Node 26 (see `.nvmrc`). In VS Code, the **dev** task starts both servers; every script below is also a task.

```sh
npm install
npm run dev:api     # http://localhost:3000/api/health, creates apps/api/data/networth.db
npm run dev:web     # http://localhost:5173, forwards /api to the API
```

**First sign-in:** with no users yet, the API prints a one-time setup link in its output. Open it to create the owner account and save a passkey; invite everyone else from the Household page. Sign-in links by email are printed there too in development, since there is no mail server. To start over, stop the API and delete `apps/api/data/networth.db`.

Checks: `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test`.

Schema change: edit `apps/api/src/db/schema.ts`, then `npm run db:generate`. Migrations run when the API starts.

## Run with Docker

```sh
docker build -t networth:local . && docker build --target api -t networth-api:local .
export PUBLIC_URL=http://localhost:8080 BETTER_AUTH_SECRET="$(openssl rand -base64 32)"
NETWORTH_IMAGE=networth NETWORTH_TAG=local docker compose up   # http://localhost:8080
```

The API container needs these, set as Coolify secrets in production:

| Variable             | Required | What it is                                                                                    |
| -------------------- | -------- | --------------------------------------------------------------------------------------------- |
| `PUBLIC_URL`         | Yes      | Where people open the app, e.g. `https://networth.example.nl`. Passkeys only work on its host |
| `BETTER_AUTH_SECRET` | Yes      | 32+ random characters (`openssl rand -base64 32`). Changing it signs everyone out             |
| `SMTP_URL`           | No       | `smtp(s)://user:pass@host:port`. Without it there are no email sign-in links                  |
| `MAIL_FROM`          | No       | Sender address, default `Networth <networth@your-host>`                                       |

On first start the API logs a one-time setup link for the owner account (valid 24 hours, replaced on every restart until used).

**Lost passkeys.** There is no email by default, so getting back in goes through links:

- A member: the owner makes a recovery link on the Household page.
- Anyone, including the owner: on the server, `docker compose exec networth-api node dist/cli.js recovery-link you@example.nl` prints a one-time sign-in link valid for 24 hours. In development: `npm run recovery-link -- you@example.nl`.

Setting `SMTP_URL` adds sign-in links by email on top of this.

## Release

`main` is protected: every change goes through a pull request that passes CI. Each push to `main` publishes both images as `edge`.

To release, run the **release** task (or `npm run release -- patch|minor|major`). It shows the next version and the commits since the last one, checks that CI passed on `origin/main`, and after you confirm, tags it and pushes the tag. CI then publishes `ghcr.io/joranslingerland/networth` and `networth-api` as `X.Y.Z`, `X.Y` and `latest`, and creates the GitHub release. Coolify deploys from `docker-compose.yml`.
