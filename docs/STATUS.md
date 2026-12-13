# Status

Where the build stands, so work can pick up from here. Last updated 13 December 2026. The plan itself is in [PLAN.md](../PLAN.md); this file tracks progress against it.

## Phase 1 · Sheet parity

The four build steps are done. Each step is its own pull request; the open ones build on each other, so merge them in order. After each merge, GitHub moves the next PR onto `main` by itself.

| Step | What                                                                                            | PR  | State                       |
| ---- | ----------------------------------------------------------------------------------------------- | --- | --------------------------- |
| 1    | Login with passkeys, households, roles, invite and recovery links                               | #5  | Merged                      |
| 1b   | Server command that prints a one-time recovery link for anyone, the owner included              | #6  | Merged                      |
| 2    | Data API: accounts, balances, rates, buckets, one-off months; isolation tests on every endpoint | #7  | Open, CI passed             |
| 3    | Sheet import from the app (Settings → Import sheet history), checked against the Totals tab     | #8  | Open, on #7, CI passed      |
| 4    | Every page on real data: overview, monthly entry, accounts, planner; mock data removed          | #9  | Open, on #8, CI was running |

### Next up

1. Merge #7, then #8, then #9. Check that #9's CI is green first.
2. Import the real sheet:
   - Sign in on the dev server with the setup link the API prints. No setup link in sight? Restart the API.
   - Download the Data, Totals, Buckets and One-offs tabs as CSV.
   - Import them under Settings → Import sheet history.
   - Delete the CSV files afterwards.
3. Check the import against the phase 1 gate: **net worth matches the sheet's totals for every month.** The import already refuses to save unless every month matches, so this mostly means confirming the dashboard looks right.
4. Set the monthly amount on any bucket that grows each month. The import brings buckets in as fixed amounts, because the sheet's formulas aren't read.
5. Make personal accounts personal. Everything comes in shared, and only the owner of an account can make it theirs: edit the account and turn off "Shared with the household".

### Still to build for phase 1

- **PWA install**, with the Dexie offline cache and the outbox for writes made offline. The cache must be cleared on sign-out.
- **Deployment through Coolify:** both images, `PUBLIC_URL` and `BETTER_AUTH_SECRET` as secrets, and the SQLite file on an encrypted volume.
- **Nightly backup** encrypted with age before it leaves the box, plus a monthly restore test.

## Decisions made along the way

- **Hono + SQLite** for the API (13 December 2026).
- **No email for now.** Recovery goes through owner recovery links and the server command (`node dist/cli.js recovery-link <email>`). Setting `SMTP_URL` later turns on email sign-in links without code changes. Revisit this with the monthly reminder.
- **Accounts are shared or your own.** Nobody, the owner included, can create an account personal to someone else, because it would be hidden from the person who made it.
- **Members can change** balances, accounts, rates, buckets and one-off months. Only the owner manages people and imports. Viewers only read.
- **The sheet import happens in the app**, not on the command line. It is owner-only, only into a household without accounts, and all-or-nothing.
- **The latest month on the dashboard** is the last month in which every open account has a balance. An account is open from its first balance until its closing month. The month to enter next is the one after that, never a future month.

## Things to know

- Running a second API and web server next to the dev ones (to test without touching dev data): give the API its own `PORT` and `DATABASE_URL`, start Vite with `NETWORTH_API_URL=http://localhost:<port> npx vite --port <port> --bypass-lock`, and sign up through the setup link that API prints.
- `gh pr edit` fails on this repo because of GitHub's deprecated Projects classic. Use `gh api -X PATCH repos/JoranSlingerland/networth/pulls/<n> -f title=… -F body=@file.md` instead.
- `docs/DESIGN.md` holds the design rules. Money uses Dutch notation with a real minus sign (`−€ 830`), and orange is reserved for the current month and the action to enter it.

## Open questions

From PLAN.md, still open:

- Who joins the household at launch, and with which role?
- Which accounts are shared and which are personal after the import?
- Reminder channel on the 1st: email, PWA push, or both? This also decides whether email comes in.

## Phase 2 and later

Unchanged from the plan: mortgage annuity schedule, Bitcoin price job, car depreciation, planner scenarios, and the reminder on the 1st. CSV export of balances also still has to be built; its button in Settings is disabled.
