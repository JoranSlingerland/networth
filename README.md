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

Checks: `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test`.

Schema change: edit `apps/api/src/db/schema.ts`, then `npm run db:generate`. Migrations run when the API starts.

## Run with Docker

```sh
docker build -t networth:local . && docker build --target api -t networth-api:local .
NETWORTH_IMAGE=networth NETWORTH_TAG=local docker compose up   # http://localhost:8080
```

## Release

`main` is protected: every change goes through a pull request that passes CI. Each push to `main` publishes both images as `edge`.

To release, run the **release** task (or `npm run release -- patch|minor|major`). It shows the next version and the commits since the last one, checks that CI passed on `origin/main`, and after you confirm, tags it and pushes the tag. CI then publishes `ghcr.io/joranslingerland/networth` and `networth-api` as `X.Y.Z`, `X.Y` and `latest`, and creates the GitHub release. Coolify deploys from `docker-compose.yml`.
