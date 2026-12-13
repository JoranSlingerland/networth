// cspell:words belegging beleggingen bezitting huis hypotheek liabilty liquide maand naam notitie oktober omschrijving oneoffs rekening rendement schuld spaarrekening sparen waarde woning
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { count, eq } from 'drizzle-orm'
import { db } from '../db/client'
import { accounts, auditLog, balances, buckets, memberships, oneOffMonths, returnAssumptions, users } from '../db/schema'
import { checkTotals, parseSheet, SheetError, type Sheet } from './sheet'

/** Finds the tabs in a folder of CSV downloads, e.g. "Vermogen tracker V3 - Data.csv". */
export function readSheetFolder(dir: string) {
  if (!existsSync(dir) || !statSync(dir).isDirectory()) throw new SheetError([`${dir} is not a folder.`])
  const files = readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.csv'))
  const find = (...tabs: string[]) => {
    const file = files.find((f) => {
      const base = f.toLowerCase().replace(/\.csv$/, '')
      return tabs.some((t) => base === t || base.endsWith(` - ${t}`) || base.endsWith(`-${t}`))
    })
    return file ? readFileSync(join(dir, file), 'utf8') : undefined
  }
  const data = find('data')
  const totals = find('totals')
  const missing = [!data && 'Data', !totals && 'Totals'].filter(Boolean)
  if (missing.length) throw new SheetError([`No ${missing.join(' or ')} CSV in ${dir}. Download each tab with File → Download → CSV.`])
  return { data: data!, totals: totals!, buckets: find('buckets'), oneOffs: find('one-offs', 'one offs', 'oneoffs') }
}

export type ImportResult =
  { ok: true; written: boolean; sheet: Sheet; months: number } | { ok: false; reason: string; mismatches?: ReturnType<typeof checkTotals>['mismatches'] }

/**
 * Imports the sheet into the household of the owner with this email, as
 * one write. The sheet is checked first: any month whose net worth differs
 * from the Totals tab stops it. Then it refuses a household that already
 * has accounts.
 */
export async function importSheet(opts: { email: string; files: ReturnType<typeof readSheetFolder>; dryRun?: boolean }): Promise<ImportResult> {
  const sheet = parseSheet(opts.files)
  const check = checkTotals(sheet)
  if (check.mismatches.length) return { ok: false, reason: "Net worth doesn't match the Totals tab.", mismatches: check.mismatches }

  const member = await db
    .select({ userId: users.id, householdId: memberships.householdId, role: memberships.role })
    .from(users)
    .innerJoin(memberships, eq(memberships.userId, users.id))
    .where(eq(users.email, opts.email.trim().toLowerCase()))
    .get()
  if (!member) return { ok: false, reason: 'Nobody in a household has that email address.' }
  if (member.role !== 'owner') return { ok: false, reason: 'Only a household owner can import the sheet.' }

  const existing = await db.select({ n: count() }).from(accounts).where(eq(accounts.householdId, member.householdId)).get()
  if (existing?.n) return { ok: false, reason: 'This household already has accounts. The import is for a household that starts empty.' }

  if (opts.dryRun) return { ok: true, written: false, sheet, months: check.months }

  const { householdId, userId } = member
  const ids = new Map(sheet.accounts.map((a) => [a.name, crypto.randomUUID()]))
  const id = (name: string) => ids.get(name)!
  // Everything comes in shared; each person can make their own accounts personal afterwards.
  const writes = [
    db.insert(accounts).values(
      sheet.accounts.map((a, sort) => ({
        id: id(a.name),
        householdId,
        ownerUserId: null,
        name: a.name,
        type: a.type,
        liquid: a.liquid,
        kind: a.kind,
        active: a.closedMonth === null,
        closedMonth: a.closedMonth,
        sort,
      })),
    ),
    // SQLite allows a limited number of values per statement, so balances go in chunks.
    ...chunks(sheet.balances, 100).map((part) =>
      db
        .insert(balances)
        .values(part.map((b) => ({ accountId: id(b.account), month: b.month, valueCents: b.valueCents, source: 'import' as const, enteredBy: userId }))),
    ),
    ...sheet.accounts.filter((a) => a.rates.length).map((a) => db.insert(returnAssumptions).values(a.rates.map((r) => ({ accountId: id(a.name), ...r })))),
    ...(sheet.buckets.length ? [db.insert(buckets).values(sheet.buckets.map((b) => ({ householdId, ...b })))] : []),
    ...(sheet.oneOffs.length ? [db.insert(oneOffMonths).values(sheet.oneOffs.map((o) => ({ householdId, ...o })))] : []),
    db.insert(auditLog).values({ householdId, userId, action: 'sheet.imported', entity: 'household', entityId: householdId }),
  ]
  await db.batch(writes as [(typeof writes)[number], ...typeof writes])
  return { ok: true, written: true, sheet, months: check.months }
}

function chunks<T>(list: T[], size: number) {
  const out: T[][] = []
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size))
  return out
}
