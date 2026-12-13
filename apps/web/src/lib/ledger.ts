import { useMemo } from 'react'
import { useQueries } from '@tanstack/react-query'
import { addMonths, toMonth, type Month } from '@networth/core'
import { api, type Account, type BalanceRow, type HouseholdData, type OneOffMonth } from './api'
import { useSession } from './session'

/*
 * Everything the overview, entry form and planner calculate from, loaded
 * once and shared through the query cache. Nothing derived is stored: every
 * figure in series.ts comes from these balances.
 */

export const queries = {
  accounts: { queryKey: ['accounts'], queryFn: () => api<{ accounts: Account[] }>('/accounts').then((r) => r.accounts) },
  balances: { queryKey: ['balances'], queryFn: () => api<{ balances: BalanceRow[] }>('/balances').then((r) => r.balances) },
  oneOffs: { queryKey: ['one-off-months'], queryFn: () => api<{ oneOffMonths: OneOffMonth[] }>('/one-off-months').then((r) => r.oneOffMonths) },
  household: { queryKey: ['household'], queryFn: () => api<HouseholdData>('/household') },
}

/** This calendar month. Months are UTC dates, so this is too. */
export const currentMonth = () => toMonth(new Date())

/** Query keys to refresh after balances or accounts change. */
export const ledgerKeys = [['accounts'], ['balances'], ['one-off-months'], ['month']]

export type Ledger = {
  accounts: Account[]
  /** First month with a balance up to the latest complete month; empty without balances */
  months: Month[]
  /** The latest month in which every account that was open has a balance */
  latest: Month | null
  /** The month to enter next: the one after the latest complete month, at most this month */
  entry: Month
  meId: string
  memberName: (userId: string | null) => string | undefined
  oneOffs: OneOffMonth[]
  balance: (accountId: string, month: Month) => number | undefined
}

/** An account counts in a month from its first balance until the month it closed. */
export const openIn = (a: Account, month: Month) => a.firstMonth !== null && a.firstMonth <= month && (!a.closedMonth || a.closedMonth >= month)

export function buildLedger(input: {
  accounts: Account[]
  balances: BalanceRow[]
  oneOffs: OneOffMonth[]
  members: HouseholdData['members']
  meId: string
  today?: Date
}): Ledger {
  const byAccount = new Map<string, Map<Month, number>>()
  for (const b of input.balances) {
    let m = byAccount.get(b.accountId)
    if (!m) byAccount.set(b.accountId, (m = new Map()))
    m.set(b.month as Month, b.valueCents)
  }
  const balance = (accountId: string, month: Month) => byAccount.get(accountId)?.get(month)

  const months = [...new Set(input.balances.map((b) => b.month as Month))].toSorted()
  const first = months[0]
  const last = months.at(-1)
  let latest: Month | null = null
  if (first && last) {
    for (let m = first; m <= last; m = addMonths(m, 1)) {
      const open = input.accounts.filter((a) => openIn(a, m))
      if (open.length && open.every((a) => balance(a.id, m) !== undefined)) latest = m
    }
  }
  const all: Month[] = []
  if (first && latest) for (let m = first; m <= latest; m = addMonths(m, 1)) all.push(m)

  const thisMonth = input.today ? toMonth(input.today) : currentMonth()
  const next = latest ? addMonths(latest, 1) : thisMonth
  const names = new Map(input.members.map((m) => [m.userId, m.name]))

  return {
    accounts: input.accounts,
    months: all,
    latest,
    entry: next < thisMonth ? next : thisMonth,
    meId: input.meId,
    memberName: (id) => (id ? names.get(id) : undefined),
    oneOffs: input.oneOffs,
    balance,
  }
}

/** The ledger, or undefined while loading; error when any part failed. */
export function useLedger() {
  const me = useSession()
  const [accounts, balances, oneOffs, household] = useQueries({ queries: [queries.accounts, queries.balances, queries.oneOffs, queries.household] })
  const error = accounts.error ?? balances.error ?? oneOffs.error ?? household.error
  const ledger = useMemo(
    () =>
      accounts.data && balances.data && oneOffs.data && household.data
        ? buildLedger({ accounts: accounts.data, balances: balances.data, oneOffs: oneOffs.data, members: household.data.members, meId: me.user.id })
        : undefined,
    [accounts.data, balances.data, oneOffs.data, household.data, me.user.id],
  )
  return { ledger, error }
}
