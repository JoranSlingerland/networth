// cspell:words liabilty
import { count, eq } from 'drizzle-orm'
import type { SheetImportInput } from '@networth/core'
import { Conflict } from '../data/household'
import { db } from '../db/client'
import { accounts, auditLog, balances, buckets, oneOffMonths, returnAssumptions } from '../db/schema'
import type { Member } from '../http/session'
import { checkTotals, parseSheet, SheetError } from './sheet'

/** The sheet can't be imported as it is; nothing was written. */
export class SheetRejected extends Error {
  constructor(
    message: string,
    readonly details: { problems?: string[]; mismatches?: ReturnType<typeof checkTotals>['mismatches'] },
  ) {
    super(message)
  }
}

/**
 * Imports the sheet into the member's household as one write, or with
 * dryRun only checks it and says what would come in. The sheet is checked
 * first: any month whose net worth differs from the Totals tab stops it.
 * A household that already has accounts is refused, so nothing doubles.
 */
export async function importSheet(member: Pick<Member, 'householdId' | 'userId'>, { files, dryRun }: SheetImportInput) {
  let sheet
  try {
    sheet = parseSheet(files)
  } catch (error) {
    if (error instanceof SheetError) throw new SheetRejected("Some rows can't be read. Nothing was imported.", { problems: error.problems })
    throw error
  }
  const check = checkTotals(sheet)
  if (check.mismatches.length) {
    throw new SheetRejected("Net worth doesn't match the Totals tab. Nothing was imported.", { mismatches: check.mismatches })
  }

  const { householdId, userId } = member
  const existing = await db.select({ n: count() }).from(accounts).where(eq(accounts.householdId, householdId)).get()
  if (existing?.n) throw new Conflict('This household already has accounts. The sheet can only be imported into a household that starts empty.')

  const months = sheet.balances.map((b) => b.month).toSorted()
  const summary = {
    written: !dryRun,
    months: check.months,
    from: months[0]!,
    to: months.at(-1)!,
    accounts: sheet.accounts.map((a) => ({
      name: a.name,
      type: a.type,
      liquid: a.liquid,
      kind: a.kind,
      closedMonth: a.closedMonth,
      rates: a.rates.length,
      balances: sheet.balances.filter((b) => b.account === a.name).length,
    })),
    balances: sheet.balances.length,
    buckets: sheet.buckets,
    oneOffs: sheet.oneOffs,
  }
  if (dryRun) return summary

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
  return summary
}

export type ImportSummary = Awaited<ReturnType<typeof importSheet>>

function chunks<T>(list: T[], size: number) {
  const out: T[][] = []
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size))
  return out
}
