# Networth web app plan

Source: the "Networth web app plan" doc, as of 2026-12-13.

## Goal and scope

The app replaces the Vermogen tracker V3 sheet with a self-hosted web app on the same stack and hosting as Packetwalk. Version 1 does everything the sheet does today; later versions add automated prices, a mortgage schedule and real returns per account.

**In scope**

- Monthly balance per account, with type, liquid flag and asset or liability, as in the Data tab today
- Multiple users in one household, each with personal and shared accounts, behind proper login
- Dashboard: key figures, the seven V3 charts, weighted expected return, box 3 snapshot on 1 January, projection
- Buckets (reserved cash), one-off months, expected return per account with history
- Import of the full sheet history (Jan 2020 to now) in one go

**Out of scope for v1**

- Bank sync (PSD2): parked, bank data comes in through CSV import
- Broker automation, since the broker has no official API
- Tax calculations beyond the 1 January snapshot, because box 3 rules are changing

**Principles**, carried over from Packetwalk where they fit

- Your data stays on your own infrastructure: no third-party SaaS holds balances
- Pulling public reference data is fine (crypto prices, ECB rates); nothing private leaves the box
- Every derived number is calculated from stored balances, never stored as a typed result

## Stack

The frontend is the Packetwalk stack unchanged; the one addition is a small API, because a finance tracker must sync between laptop and phone and IndexedDB alone keeps data in one browser.

| Layer           | Choice                                      | Same as Packetwalk | Notes                                                                                                               |
| --------------- | ------------------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------- |
| Build           | Vite + React + TypeScript                   | Yes                | Strict TS, path aliases                                                                                             |
| UI              | shadcn/ui + Tailwind                        | Yes                | Dashboard cards, tables, dialogs                                                                                    |
| Charts          | Recharts (via shadcn charts)                | New                | Replaces React Flow, which this app does not need                                                                   |
| State           | Zustand                                     | Yes                | UI state, selected month, filters                                                                                   |
| Local store     | Dexie / IndexedDB                           | Yes                | Offline cache and outbox for writes made offline                                                                    |
| CSV import      | Papa Parse                                  | Yes                | Sheet export and bank CSVs                                                                                          |
| Forms           | react-hook-form + zod                       | New                | Monthly entry form, validation shared with the API                                                                  |
| Money and dates | Integer cents, date-fns                     | New                | No floats for amounts                                                                                               |
| Tests           | Vitest                                      | Yes                | Return maths (XIRR, weighted return, annuity) and tenant isolation fully unit-tested                                |
| API             | Hono on Node + SQLite (Drizzle ORM)         | New                | One small service, TypeScript end to end, zod schemas shared                                                        |
| Auth            | Better Auth, passkey and magic-link plugins | New                | Runs inside the API; users, sessions and passkeys. Households, roles and single-use invite links are our own tables |
| Container       | Multi-stage Docker: Node build, nginx serve | Yes                | nginx also proxies /api to the API container                                                                        |
| Hosting         | Coolify, behind Tailscale + IP allowlist    | Yes                | Own subdomain, Tailscale only                                                                                       |

Why Hono + SQLite rather than ASP.NET Core + Postgres: one language across client and server, shared zod types, and a single-file database that is trivial to back up. Decided on 13 Dec 2026: Hono for the API.

## Architecture

```mermaid
flowchart LR
  subgraph Devices[Your devices]
    Laptop[Laptop<br/>browser]
    Phone[Phone<br/>PWA, offline queue]
  end
  subgraph Host[Coolify host behind Tailscale + IP allowlist]
    Web[web container<br/>nginx serves the React PWA, proxies /api]
    API[api container - Hono<br/>multi-user auth, households, balances, import<br/>jobs: prices, reminders, snapshots]
    DB[(SQLite on encrypted volume)]
  end
  subgraph Out[Outbound, API only]
    Notify[Email / push<br/>reminder on the 1st]
    Price[Price API<br/>public BTC/EUR]
    Backup[Backup storage<br/>S3, age-encrypted]
  end
  Laptop -- HTTPS over Tailscale --> Web
  Phone --> Web
  Web --> API --> DB
  API --> Notify
  API --> Price
  API --> Backup
```

The browser only ever calls its own origin; nginx proxies /api to the API container, which owns the database and makes every outbound call, so the frontend CSP stays at `connect-src 'self'`.

## Data model

Ten tables cover everything in the sheet, the household model and the later phases; balances stay one row per account per month, like the Data tab.

| Table              | Key columns                                                                                                                                                 | Replaces in the sheet                                     |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| users              | id, name, email, passkeys (managed by Better Auth)                                                                                                          | Nothing: the sheet has one user                           |
| households         | id, name                                                                                                                                                    | Nothing                                                   |
| memberships        | user_id, household_id, role (owner, member, viewer)                                                                                                         | Nothing                                                   |
| accounts           | id, household_id, owner_user_id (empty = shared), name, type (savings, investments, property, car, mortgage), liquid, kind (asset, liability), active, sort | Account, Type, Liquid, Asset/Liability columns            |
| balances           | account_id, month (first day), value_cents, source (manual, import, price, schedule), entered_by, note                                                      | Date and Value columns                                    |
| return_assumptions | account_id, valid_from, annual_rate                                                                                                                         | Return percentage typed on every row                      |
| buckets            | household_id, name, amount_cents or formula (monthly accrual, start date)                                                                                   | Buckets tab, incl. funds that grow a fixed amount a month |
| one_off_months     | household_id, month, note                                                                                                                                   | One-offs tab                                              |
| cashflows          | account_id, date, amount_cents, kind (deposit, withdrawal)                                                                                                  | Nothing yet; feeds real returns in phase 3                |
| holdings           | account_id, symbol, quantity                                                                                                                                | Nothing yet; Bitcoin quantity for automatic pricing       |

Rules that keep the numbers honest:

- Every query is scoped to the signed-in user's household; a personal account is visible only to its owner, a shared one to all members
- A month is complete when every active account has a balance; the dashboard shows the latest complete month
- Expected return for a month uses the rate valid on that date, so history keeps the rates you had then (an old, lower savings rate stays on the old months)
- Liabilities are stored negative, as in the sheet, so net worth is a plain sum

## Features by module

Seven modules: users and household first, then the three that match V3, then the three the sheet cannot do.

| Module                | What it does                                                                                                                                                                     | Phase   |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| Users and household   | Login with passkeys, invite members with a role, personal vs shared accounts, a view filter for mine, shared or all                                                              | 1       |
| Monthly entry         | One form per month: every active account, last month's value shown beside the field, warnings for a missing account or a move above ±X%                                          | 1       |
| Dashboard             | Key figures, net worth over time, monthly change with 12M average, liquid wealth stacked, year-end bars, assets donut, box 3 basis, expected return chart, weighted return table | 1       |
| Accounts and settings | Add or close accounts, set return assumptions with a valid-from date, buckets, one-off months                                                                                    | 1       |
| Planner               | Projection with your own contribution and return scenarios, later Monte Carlo with a spread band; goals such as emergency fund of N months                                       | 2 and 4 |
| Automation            | Mortgage balance from an annuity schedule, Bitcoin value from quantity × price, car value with monthly depreciation                                                              | 2       |
| Real returns          | Deposits vs market split, XIRR per account and total, time-weighted return for the broker account                                                                                | 3       |

The app is installable as a PWA, so the monthly entry works on your phone; writes made offline queue in Dexie and sync when the API is reachable.

## Integrations

Only public data is fetched automatically in v2; anything tied to your own accounts stays manual or comes in by CSV upload, and PSD2 bank sync is parked.

| Source                    | Account       | How                                                                                             | Phase           | Status                                 |
| ------------------------- | ------------- | ----------------------------------------------------------------------------------------------- | --------------- | -------------------------------------- |
| Crypto price API (public) | Bitcoin       | API job fetches BTC/EUR daily; value = quantity × price                                         | 2               | Public data, fits the principles       |
| Annuity formula           | Mortgage      | Principal, rate and term in settings; schedule generated, deviations entered as extra repayment | 2               | No external call                       |
| Depreciation rule         | Car           | Monthly % from the return assumption, overridable with a market valuation                       | 2               | No external call                       |
| Bank CSV import           | Savings banks | Papa Parse mapping per bank; fills balances and cashflows                                       | 3               | The way bank data comes in             |
| Broker export             | Broker        | Account statement CSV for deposits; value stays manual                                          | 3               | No official API                        |
| PSD2 aggregator           | Bank accounts | Consent-based balance and transaction sync                                                      | Parked          | Not planned while CSV import is enough |
| Funda / WOZ               | Home          | Manual, a few times a year                                                                      | Never automated | No API                                 |

All outbound calls go from the API container, never the browser, so the frontend CSP stays at `connect-src 'self'` as in Packetwalk.

## Security and privacy

Proper multi-user auth is part of phase 1, and the Tailscale boundary from Packetwalk stays as the outer layer around it.

- **Network:** reachable only over Tailscale and the VPS IP allowlist (home and work); no public DNS answer for the API path
- **Login:** Better Auth in the API; passkeys (WebAuthn) as the main login and a second passkey per user encouraged. Recovery without email: the owner makes a one-time link for a member, and a command on the server makes one for anyone, the owner included. An emailed magic link is added once there is an SMTP server
- **Sessions:** HttpOnly, Secure, SameSite=Strict cookie; server-side sessions so a lost phone can be signed out from another device
- **Households and roles:** owner manages users and settings, member enters balances and sees shared plus own accounts, viewer reads only
- **Invites:** the owner invites by a single-use link with a role; no open sign-up
- **Authorization:** one middleware resolves user and household per request, and all data access goes through one layer that filters on household_id and owner_user_id; isolation tests per endpoint in Vitest
- **Audit log:** who entered or changed which balance, and when
- **Headers:** CSP `default-src 'self'; connect-src 'self'`, no inline scripts, HSTS, frame-ancestors none
- **Data at rest:** SQLite file on an encrypted volume; nightly backup encrypted with age before it leaves the box
- **Secrets:** API keys and auth secrets in Coolify secrets, never in the repo or the image
- **Local cache:** the Dexie cache is cleared on logout, so a lost phone holds no balances once signed out
- **Logging:** request logs without amounts or account names

## Infrastructure, CI/CD and operations

One Git repo, two containers, deployed by Coolify from a push to main; this time from a real repo instead of an inline Dockerfile.

**Repo layout**

```
networth/
  apps/web/        Vite + React frontend
  apps/api/        Hono API, Drizzle schema, jobs
  packages/core/   zod schemas, money and return maths (XIRR, annuity, weighted return)
  nginx/           nginx template and security headers for the web image
  Dockerfile       two targets: api, and web (Node build, nginx serve)
  docker-compose.yml
  scripts/         release.mjs, import-sheet.ts, backup.sh
```

**Pipeline**

1. GitHub Actions on every pull request: typecheck, lint, format, Vitest (core maths must stay at full coverage), build, then both images built and smoke-tested together
2. On main: push both images to GHCR as `edge`
3. Release: `scripts/release.mjs` tags origin/main as `vX.Y.Z` once its CI passed; CI pushes `X.Y.Z`, `X.Y` and `latest` and creates the GitHub release
4. Coolify pulls the release images and redeploys the compose stack

**Operations**

- Backups: nightly `sqlite3 .backup`, encrypted, to S3-compatible storage, 30 days kept; a monthly restore test as a scheduled job
- Jobs in the API: daily price fetch, monthly reminder on the 1st (email or push), monthly snapshot after the month is complete
- Monitoring: Coolify health check on `/api/health`; an uptime ping over Tailscale is enough at this size

## Migration from the Google Sheet

The Data tab (the full monthly history) moves over in one import, and the sheet's own totals are the test that it worked.

1. Export the Data, Buckets and One-offs tabs of V3 as CSV
2. `scripts/import-sheet.ts` creates one account per distinct Account name, taking Type, Liquid and Asset/Liability from its latest row
3. Each row becomes a balance; each change in Return percentage per account becomes a return_assumptions entry with that month as valid_from
4. Closed accounts are marked inactive, keeping their history
5. Check: net worth per month must match the sheet's Totals column to the cent for every month, plus the V3 dashboard figures (net worth and weighted return for the latest month)
6. Run both side by side for two months, then set V3 to read-only

## Roadmap

Phase 1 alone replaces the sheet; each later phase adds automation. Effort is a rough estimate in weekends of hobby time.

| Phase                  | Contents                                                                                                                                                              | Effort          | Gate to the next phase                               |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- | ---------------------------------------------------- |
| 1 · Sheet parity       | Repo, containers and Coolify deploy, multi-user auth with passkeys and roles, sheet import; monthly entry form, dashboard with the V3 charts and figures, PWA install | 3 to 4 weekends | Net worth matches the sheet's totals for every month |
| 2 · Automation         | Mortgage annuity schedule, Bitcoin price job, car depreciation rule; planner with your own contribution and return scenarios, reminder on the 1st                     | 1 weekend       | Mortgage, Bitcoin and car need no manual entry       |
| 3 · Real returns       | Bank CSV import per savings bank, broker statement for deposits; cashflows table, deposits vs market split, XIRR and time-weighted return                             | 2 weekends      | Broker XIRR checked by hand                          |
| 4 · Planner and goals  | Monte Carlo projection with a spread band, goals such as an emergency fund of N months; push notifications for goals and large monthly moves                          | 1 to 2 weekends | Only if CSV import becomes a burden                  |
| 5 · Bank sync (parked) | PSD2 balance and transaction sync, not planned for now; bank data comes in by CSV upload in the meantime                                                              | parked          | —                                                    |

## Risks and open questions

With bank sync parked, the main risk is data leaking between users; everything else is a known build.

| Risk                                             | Impact                                    | Mitigation                                                                      |
| ------------------------------------------------ | ----------------------------------------- | ------------------------------------------------------------------------------- |
| A query misses the household or owner filter     | One user sees another's personal accounts | All data access through one scoped layer; isolation tests per endpoint          |
| A user loses their only passkey                  | Locked out                                | Second passkey per user, owner recovery links, a recovery command on the server |
| SQLite file lost or corrupted                    | All history gone                          | Nightly encrypted backup plus monthly restore test                              |
| Return maths wrong (XIRR edge cases, month ends) | Misleading figures                        | Core package unit-tested against the V3 sheet values                            |
| Box 3 rules change                               | Snapshot misread as a tax figure          | Show balances on 1 January only, no tax calculation                             |
| Maintenance drifts                               | Dependencies go stale                     | Dependabot in the repo, weekly npm and monthly Actions and Docker updates       |

**Open questions**

- [ ] Who joins the household at launch, and with which role?
- [ ] Which accounts are shared and which are personal after the import?
- [ ] Reminder channel on the 1st: email, PWA push, or both?
