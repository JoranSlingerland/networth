import type { AccountInput, AccountPatch, BucketInput, MonthlyEntryInput } from '@networth/core'
import { addMonths, toMonth, type Month } from '@networth/core'
import { and, asc, count, eq, gte, inArray, lte, min, sql } from 'drizzle-orm'
import { db } from '../db/client'
import { accounts, auditLog, balances, buckets, cashflows, holdings, oneOffMonths, returnAssumptions } from '../db/schema'
import type { Member } from '../http/session'
import { Conflict, Invalid, NotFound, visibleAccounts } from './household'

/*
 * Accounts, balances, rates, buckets and one-off months. Like householdData,
 * everything is limited to the signed-in member's household, and personal
 * accounts to their owner: someone else's personal account answers 404,
 * exactly like an id that doesn't exist.
 */

const NO_ACCOUNT = 'Account not found.'

export function financeData(member: Member) {
  const { householdId, userId } = member

  const audit = (action: string, entity: string, entityId: string) => db.insert(auditLog).values({ householdId, userId, action, entity, entityId })

  const visible = () => visibleAccounts(member)

  async function account(id: string) {
    const row = await db
      .select()
      .from(accounts)
      .where(and(eq(accounts.id, id), visible()))
      .get()
    if (!row) throw new NotFound(NO_ACCOUNT)
    return row
  }

  /** An account is either shared or yours: making it someone else's would hide it from you. */
  function checkOwner(ownerUserId: string | null | undefined) {
    if (ownerUserId !== undefined && ownerUserId !== null && ownerUserId !== userId) {
      throw new Invalid('An account is either shared or your own personal account.')
    }
  }

  function checkSign(kind: 'asset' | 'liability', valueCents: number, name: string) {
    if (kind === 'liability' && valueCents > 0) throw new Invalid(`${name} is a liability, so its balance is zero or negative.`)
    if (kind === 'asset' && valueCents < 0) throw new Invalid(`${name} is an asset, so its balance is zero or positive.`)
  }

  const balanceCount = async (accountId: string) => (await db.select({ n: count() }).from(balances).where(eq(balances.accountId, accountId)).get())?.n ?? 0

  async function balanceRows(range: { from?: Month; to?: Month } = {}) {
    return db
      .select({
        accountId: balances.accountId,
        month: balances.month,
        valueCents: balances.valueCents,
        source: balances.source,
        note: balances.note,
        enteredBy: balances.enteredBy,
      })
      .from(balances)
      .innerJoin(accounts, eq(accounts.id, balances.accountId))
      .where(and(visible(), range.from ? gte(balances.month, range.from) : undefined, range.to ? lte(balances.month, range.to) : undefined))
      .orderBy(asc(balances.month))
  }

  return {
    /** Every visible account, closed ones included, with its rate history and first month. */
    async accounts() {
      const rows = await db
        .select({
          id: accounts.id,
          name: accounts.name,
          institution: accounts.institution,
          type: accounts.type,
          liquid: accounts.liquid,
          kind: accounts.kind,
          ownerUserId: accounts.ownerUserId,
          active: accounts.active,
          closedMonth: accounts.closedMonth,
          sort: accounts.sort,
          firstMonth: min(balances.month),
        })
        .from(accounts)
        .leftJoin(balances, eq(balances.accountId, accounts.id))
        .where(visible())
        .groupBy(accounts.id)
        .orderBy(asc(accounts.sort), asc(accounts.createdAt))
      const ids = rows.map((r) => r.id)
      const rates = ids.length
        ? await db.select().from(returnAssumptions).where(inArray(returnAssumptions.accountId, ids)).orderBy(asc(returnAssumptions.validFrom))
        : []
      return rows.map((r) => ({
        ...r,
        rates: rates.filter((x) => x.accountId === r.id).map(({ validFrom, annualRate }) => ({ validFrom, annualRate })),
      }))
    },

    async createAccount(input: AccountInput) {
      checkOwner(input.ownerUserId)
      const last = await db
        .select({ sort: sql<number>`coalesce(max(${accounts.sort}), -1)` })
        .from(accounts)
        .where(eq(accounts.householdId, householdId))
        .get()
      const [row] = await db
        .insert(accounts)
        .values({ ...input, householdId, sort: (last?.sort ?? -1) + 1 })
        .returning({ id: accounts.id })
      await audit('account.created', 'account', row!.id)
      return { id: row!.id }
    },

    async updateAccount(id: string, patch: AccountPatch) {
      const current = await account(id)
      checkOwner(patch.ownerUserId)
      if (patch.kind && patch.kind !== current.kind && (await balanceCount(id))) {
        throw new Conflict('This account already has balances, so it stays an asset or a liability. Close it and add a new one instead.')
      }
      const { closedMonth, ...rest } = patch
      const closing = closedMonth === undefined ? {} : { closedMonth, active: closedMonth === null }
      await db.batch([
        db
          .update(accounts)
          .set({ ...rest, ...closing })
          .where(and(eq(accounts.id, id), visible())),
        audit(closedMonth ? 'account.closed' : closedMonth === null ? 'account.reopened' : 'account.updated', 'account', id),
      ])
    },

    /** Only for an account added by mistake: one with history is closed instead. */
    async deleteAccount(id: string) {
      await account(id)
      if (await balanceCount(id)) throw new Conflict('This account has balances. Close it instead, so its history stays.')
      await db.batch([
        db.delete(returnAssumptions).where(eq(returnAssumptions.accountId, id)),
        db.delete(cashflows).where(eq(cashflows.accountId, id)),
        db.delete(holdings).where(eq(holdings.accountId, id)),
        db.delete(accounts).where(and(eq(accounts.id, id), visible())),
        audit('account.deleted', 'account', id),
      ])
    },

    /** The rate that applies from validFrom until the next one. Setting the same month again replaces it. */
    async setRate(accountId: string, validFrom: Month, annualRate: number) {
      await account(accountId)
      await db.batch([
        db
          .insert(returnAssumptions)
          .values({ accountId, validFrom, annualRate })
          .onConflictDoUpdate({ target: [returnAssumptions.accountId, returnAssumptions.validFrom], set: { annualRate } }),
        audit('rate.set', 'account', accountId),
      ])
    },

    async deleteRate(accountId: string, validFrom: Month) {
      await account(accountId)
      const [row] = await db
        .delete(returnAssumptions)
        .where(and(eq(returnAssumptions.accountId, accountId), eq(returnAssumptions.validFrom, validFrom)))
        .returning({ accountId: returnAssumptions.accountId })
      if (!row) throw new NotFound('No rate starts in that month.')
      await audit('rate.deleted', 'account', accountId)
    },

    /** Balances of visible accounts, optionally between two months (both included). */
    balances: balanceRows,

    /** Saves one month's entry as one write: every account must be visible and every sign right, or nothing is saved. */
    async saveMonth(entry: MonthlyEntryInput) {
      const ids = entry.balances.map((b) => b.accountId)
      const found = await db
        .select({ id: accounts.id, kind: accounts.kind, name: accounts.name })
        .from(accounts)
        .where(and(inArray(accounts.id, ids), visible()))
      if (found.length !== ids.length) throw new NotFound(NO_ACCOUNT)
      const byId = new Map(found.map((a) => [a.id, a]))
      for (const b of entry.balances) {
        const a = byId.get(b.accountId)!
        checkSign(a.kind, b.valueCents, a.name)
      }
      const writes = entry.balances.flatMap((b) => {
        const values = { valueCents: b.valueCents, note: b.note || null, source: 'manual' as const, enteredBy: userId }
        return [
          db
            .insert(balances)
            .values({ accountId: b.accountId, month: entry.month, ...values })
            .onConflictDoUpdate({ target: [balances.accountId, balances.month], set: values }),
          audit('balance.set', 'balance', `${b.accountId}@${entry.month}`),
        ]
      })
      await db.batch(writes as [(typeof writes)[number], ...typeof writes])
    },

    async deleteBalance(accountId: string, month: Month) {
      await account(accountId)
      const [row] = await db
        .delete(balances)
        .where(and(eq(balances.accountId, accountId), eq(balances.month, month)))
        .returning({ month: balances.month })
      if (!row) throw new NotFound('No balance for that month.')
      await audit('balance.deleted', 'balance', `${accountId}@${month}`)
    },

    /**
     * What the monthly entry form needs: each account expected that month,
     * with its value and last month's beside it. An account is expected from
     * its first balance (or the month it was added) until the month it closed.
     */
    async month(month: Month) {
      const previous = addMonths(month, -1)
      const [list, rows] = await Promise.all([
        db
          .select({
            id: accounts.id,
            name: accounts.name,
            kind: accounts.kind,
            ownerUserId: accounts.ownerUserId,
            closedMonth: accounts.closedMonth,
            createdAt: accounts.createdAt,
            firstMonth: min(balances.month),
          })
          .from(accounts)
          .leftJoin(balances, eq(balances.accountId, accounts.id))
          .where(visible())
          .groupBy(accounts.id)
          .orderBy(asc(accounts.sort), asc(accounts.createdAt)),
        balanceRows({ from: previous, to: month }),
      ])
      const value = (id: string, m: Month) => rows.find((r) => r.accountId === id && r.month === m)
      const expected = list.filter((a) => {
        if (a.closedMonth && a.closedMonth < month) return false
        return (a.firstMonth ?? toMonth(a.createdAt)) <= month
      })
      const entries = expected.map((a) => ({
        accountId: a.id,
        name: a.name,
        kind: a.kind,
        ownerUserId: a.ownerUserId,
        valueCents: value(a.id, month)?.valueCents ?? null,
        note: value(a.id, month)?.note ?? null,
        enteredBy: value(a.id, month)?.enteredBy ?? null,
        previousCents: value(a.id, previous)?.valueCents ?? null,
      }))
      return { month, complete: entries.length > 0 && entries.every((e) => e.valueCents !== null), accounts: entries }
    },

    async buckets() {
      return db
        .select({
          id: buckets.id,
          name: buckets.name,
          amountCents: buckets.amountCents,
          monthlyAccrualCents: buckets.monthlyAccrualCents,
          startMonth: buckets.startMonth,
        })
        .from(buckets)
        .where(eq(buckets.householdId, householdId))
        .orderBy(asc(buckets.name))
    },

    async createBucket(input: BucketInput) {
      const [row] = await db
        .insert(buckets)
        .values({ ...input, householdId })
        .returning({ id: buckets.id })
      await audit('bucket.created', 'bucket', row!.id)
      return { id: row!.id }
    },

    async replaceBucket(id: string, input: BucketInput) {
      const [row] = await db
        .update(buckets)
        .set(input)
        .where(and(eq(buckets.id, id), eq(buckets.householdId, householdId)))
        .returning({ id: buckets.id })
      if (!row) throw new NotFound('Bucket not found.')
      await audit('bucket.updated', 'bucket', id)
    },

    async deleteBucket(id: string) {
      const [row] = await db
        .delete(buckets)
        .where(and(eq(buckets.id, id), eq(buckets.householdId, householdId)))
        .returning({ id: buckets.id })
      if (!row) throw new NotFound('Bucket not found.')
      await audit('bucket.deleted', 'bucket', id)
    },

    async oneOffMonths() {
      return db
        .select({ month: oneOffMonths.month, note: oneOffMonths.note })
        .from(oneOffMonths)
        .where(eq(oneOffMonths.householdId, householdId))
        .orderBy(asc(oneOffMonths.month))
    },

    async setOneOff(month: Month, note: string) {
      await db.batch([
        db
          .insert(oneOffMonths)
          .values({ householdId, month, note })
          .onConflictDoUpdate({ target: [oneOffMonths.householdId, oneOffMonths.month], set: { note } }),
        audit('one-off.set', 'one-off', month),
      ])
    },

    async deleteOneOff(month: Month) {
      const [row] = await db
        .delete(oneOffMonths)
        .where(and(eq(oneOffMonths.householdId, householdId), eq(oneOffMonths.month, month)))
        .returning({ month: oneOffMonths.month })
      if (!row) throw new NotFound('That month is not marked as a one-off.')
      await audit('one-off.deleted', 'one-off', month)
    },
  }
}
