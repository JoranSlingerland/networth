/*
 * Derived figures, computed from the stored monthly balances: nothing here
 * is stored, every number comes from the ledger.
 */
import { addMonths, type Month } from '@networth/core'
import type { Account, AccountType } from './api'
import type { Ledger } from './ledger'

export type View = 'all' | 'mine' | 'shared'

/** The API only returns accounts you may see; the view narrows that to yours or the shared ones. */
export function visibleAccounts(L: Ledger, view: View, { includeClosed = true } = {}): Account[] {
  return L.accounts.filter((a) => {
    if (!includeClosed && !a.active) return false
    if (view === 'mine') return a.ownerUserId === L.meId
    if (view === 'shared') return a.ownerUserId === null
    return true
  })
}

export function ownerName(L: Ledger, a: Account) {
  if (a.ownerUserId === null) return 'Shared'
  if (a.ownerUserId === L.meId) return 'You'
  return L.memberName(a.ownerUserId)?.split(' ')[0] ?? 'Someone else'
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)

export function netWorthAt(L: Ledger, view: View, month: Month) {
  return sum(visibleAccounts(L, view).map((a) => L.balance(a.id, month) ?? 0))
}

export function netWorthSeries(L: Ledger, view: View) {
  return L.months.map((month) => ({ month, value: netWorthAt(L, view, month) }))
}

export function monthlyChange(L: Ledger, view: View) {
  const nw = netWorthSeries(L, view)
  const changes = nw.slice(1).map((p, i) => ({ month: p.month, change: p.value - nw[i]!.value }))
  // One-off months (a house purchase, a bonus) stay out of the average.
  const oneOff = new Set(L.oneOffs.map((o) => o.month))
  return changes.map((c, i) => {
    const window = changes.slice(Math.max(0, i - 11), i + 1).filter((w) => !oneOff.has(w.month))
    return { ...c, oneOff: oneOff.has(c.month), avg12: window.length ? Math.round(sum(window.map((w) => w.change)) / window.length) : 0 }
  })
}

export const ASSET_TYPES = ['savings', 'investments', 'property', 'car'] as const satisfies readonly AccountType[]
export type AssetType = (typeof ASSET_TYPES)[number]

export const TYPE_LABEL: Record<AccountType, string> = {
  savings: 'Savings',
  investments: 'Investments',
  property: 'Property',
  car: 'Car',
  mortgage: 'Mortgage',
}

export const TYPE_COLOR: Record<AssetType, string> = {
  savings: 'var(--series-savings)',
  investments: 'var(--series-investments)',
  property: 'var(--series-property)',
  car: 'var(--series-car)',
}

function byType(L: Ledger, view: View, month: Month, filter: (a: Account) => boolean) {
  const out = { savings: 0, investments: 0, property: 0, car: 0, mortgage: 0 } satisfies Record<AccountType, number>
  for (const a of visibleAccounts(L, view).filter(filter)) out[a.type] += L.balance(a.id, month) ?? 0
  return out
}

export function liquidSeries(L: Ledger, view: View) {
  return L.months.map((month) => {
    const t = byType(L, view, month, (a) => a.liquid)
    return { month, savings: t.savings, investments: t.investments }
  })
}

export function composition(L: Ledger, view: View, month: Month) {
  const t = byType(L, view, month, () => true)
  const assets = ASSET_TYPES.map((type) => ({ type, value: t[type] })).filter((x) => x.value > 0)
  return { assets, totalAssets: sum(assets.map((a) => a.value)), liabilities: t.mortgage }
}

export function yearEnd(L: Ledger, view: View) {
  const latest = L.latest!
  const years = [...new Set(L.months.map((m) => Number(m.slice(0, 4))))]
  return years.map((year) => {
    const dec = `${year}-12-01` as Month
    const month = dec <= latest ? dec : latest
    return { year: String(year), month, value: netWorthAt(L, view, month), partial: month !== dec }
  })
}

/** The rate valid in that month: the latest one that started on or before it. */
export function rateAt(a: Account, month: Month) {
  let rate = 0
  for (const r of a.rates) if (r.validFrom <= month) rate = r.annualRate
  return rate
}

export function expectedReturns(L: Ledger, view: View, month: Month) {
  const rows = visibleAccounts(L, view, { includeClosed: false }).map((a) => {
    const value = L.balance(a.id, month) ?? 0
    const rate = rateAt(a, month)
    return { account: a, value, rate, expected: Math.round(value * rate) }
  })
  const expected = sum(rows.map((r) => r.expected))
  const net = sum(rows.map((r) => r.value))
  return { rows, expected, weighted: net === 0 ? 0 : expected / net }
}

/** Expected yearly return, in euros, at each month: the rates valid then. */
export function expectedReturnSeries(L: Ledger, view: View) {
  const accs = visibleAccounts(L, view)
  return L.months.map((month) => {
    const expected = sum(accs.map((a) => Math.round((L.balance(a.id, month) ?? 0) * rateAt(a, month))))
    const net = sum(accs.map((a) => L.balance(a.id, month) ?? 0))
    return { month, expected, weighted: net === 0 ? 0 : expected / net }
  })
}

/** Box 3 looks at balances on 1 January. Own home and mortgage are box 1; the car is exempt. */
export function box3(L: Ledger, view: View) {
  const years = [...new Set(L.months.map((m) => Number(m.slice(0, 4))))]
  return years.map((year) => {
    const t = byType(L, view, `${year}-01-01` as Month, () => true)
    return { year, savings: t.savings, investments: t.investments, total: t.savings + t.investments }
  })
}

/** Headline figures for the latest complete month. Only for a ledger with at least one month. */
export function keyFigures(L: Ledger, view: View) {
  const nw = netWorthSeries(L, view)
  const last = nw.at(-1)!
  const prev = nw.at(-2) ?? last
  const yearAgo = nw.find((p) => p.month === addMonths(last.month, -12))
  const liquid = liquidSeries(L, view).at(-1)!
  const { weighted, expected } = expectedReturns(L, view, last.month)
  return {
    netWorth: last.value,
    change: last.value - prev.value,
    changePct: prev.value === 0 ? 0 : (last.value - prev.value) / Math.abs(prev.value),
    yearChange: yearAgo ? last.value - yearAgo.value : null,
    liquid: liquid.savings + liquid.investments,
    weighted,
    expected,
  }
}
