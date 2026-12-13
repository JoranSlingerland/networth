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

## Import the sheet

The Vermogen tracker V3 history comes in once, into a household that has no accounts yet:

1. In Google Sheets, download the **Data**, **Totals**, **Buckets** and **One-offs** tabs with File → Download → CSV, into one folder outside this repo.
2. Check them first: `npm run import-sheet -- you@example.nl C:/path/to/folder --dry-run`. It lists every row it can't read, and every month where net worth differs from the Totals tab, to the cent.
3. Import: the same command without `--dry-run`. On the server, copy the folder in and run it there:
   `docker compose cp ./sheet networth-api:/tmp/sheet && docker compose exec networth-api node dist/cli.js import-sheet you@example.nl /tmp/sheet`

You give the email of the household owner. Nothing is written unless every month matches, and the import is one write, so it lands completely or not at all. Return percentages become a rate history per account, with a new rate wherever the sheet's rate changes. An account whose last balance is before the latest month comes in closed. Every account comes in shared; each person can make their own personal afterwards. Buckets come in as fixed amounts, so set a monthly amount on the Accounts page for a fund that grows. Delete the CSV files afterwards: they hold your balances.

## API

Everything under `/api` needs a session, and every query is limited to your household. Someone else's personal account answers 404, exactly like an id that doesn't exist. Viewers can read; owners and members can change the money. Amounts are integer cents, and months are the first day of the month (`2026-12-01`).

| Endpoint                                                            | What it does                                                                       |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `GET/POST /accounts`, `PATCH/DELETE /accounts/:id`                  | Shared and your own accounts; `closedMonth` closes one. Only empty accounts delete |
| `PUT/DELETE /accounts/:id/rates/:validFrom`                         | Expected annual return as a fraction, valid from that month until the next one     |
| `GET /balances?from&to`, `PUT /balances`, `DELETE /balances/:id/:m` | `PUT` saves one month for several accounts in one write; liabilities are negative  |
| `GET /months/:month`                                                | The entry form: each account expected that month, its value and last month's       |
| `GET/POST /buckets`, `PUT/DELETE /buckets/:id`                      | Reserved cash: a fixed amount, or one that grows monthly from a start month        |
| `GET /one-off-months`, `PUT/DELETE /one-off-months/:month`          | Months marked as unusual, with a note                                              |

Every change is written to the audit log with ids only, never amounts or names.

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
