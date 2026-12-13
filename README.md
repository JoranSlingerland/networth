# Vermogen

Self-hosted net worth tracker that replaces the Vermogen tracker V3 Google Sheet. See [PLAN.md](PLAN.md) for scope, data model and roadmap.

## Layout

```
apps/web/        Vite + React + Tailwind frontend (shadcn-ready, `@/` alias)
apps/api/        Hono API, Drizzle schema and migrations (SQLite via libSQL)
packages/core/   zod schemas, money (integer cents) and month helpers, later the return maths
docker/          web.Dockerfile (Node build, nginx serve), api.Dockerfile, nginx.conf
```

## Develop

```sh
npm install
npm run dev:api     # http://localhost:3000/api/health, creates apps/api/data/vermogen.db
npm run dev:web     # http://localhost:5173, proxies /api to the API
```

Checks: `npm run typecheck`, `npm run lint`, `npm test`.

Schema change: edit `apps/api/src/db/schema.ts`, then `npm run db:generate -w @vermogen/api`. Migrations run when the API starts.

## Run with Docker

```sh
docker compose up --build   # http://localhost:8080
```

In production Coolify deploys the compose stack behind Tailscale; CI pushes both images to GHCR on main.
