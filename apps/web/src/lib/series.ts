/*
 * Derived figures, computed from balances the way the API will: nothing here
 * is stored, every number comes from the monthly balances.
 */
import { addMonths, type Month } from '@networth/core'
import { accounts, balance, LATEST_MONTH, members, MONTHS, oneOffMonths, returnAssumptions, type Account, type AccountType } from '@/mock/household'

export type View = 'all' | 'mine' | 'shared'

export const me = members.find((m) => m.you)!

/** A personal account is visible only to its owner; shared ones to everyone. */
export function visibleAccounts(view: View, { includeClosed = true } = {}): Account[] {
  return accounts.filter((a) => {
    if (a.ownerId !== null && a.ownerId !== me.id) return false
    if (!includeClosed && !a.active) return false
    if (view === 'mine') return a.ownerId === me.id
    if (view === 'shared') return a.ownerId === null
    return true
  })
}

export function ownerName(a: Account) {
  if (a.ownerId === null) return 'Shared'
  return a.ownerId === me.id ? 'You' : (members.find((m) => m.id === a.ownerId)?.name.split(' ')[0] ?? 'Unknown')
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)

export function netWorthAt(view: View, month: Month) {
  return sum(visibleAccounts(view).map((a) => balance(a.id, month) ?? 0))
}

export function netWorthSeries(view: View) {
  return MONTHS.map((month) => ({ month, value: netWorthAt(view, month) }))
}

export function monthlyChange(view: View) {
  const nw = netWorthSeries(view)
  const changes = nw.slice(1).map((p, i) => ({ month: p.month, change: p.value - nw[i]!.value }))
  // One-off months (a house purchase, a bonus) stay out of the average.
  const oneOff = new Set(oneOffMonths.map((o) => o.month))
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

function byType(view: View, month: Month, filter: (a: Account) => boolean) {
  const out = { savings: 0, investments: 0, property: 0, car: 0, mortgage: 0 } satisfies Record<AccountType, number>
  for (const a of visibleAccounts(view).filter(filter)) out[a.type] += balance(a.id, month) ?? 0
  return out
}

export function liquidSeries(view: View) {
  return MONTHS.map((month) => {
    const t = byType(view, month, (a) => a.liquid)
    return { month, savings: t.savings, investments: t.investments }
  })
}

export function composition(view: View, month: Month = LATEST_MONTH) {
  const t = byType(view, month, () => true)
  const assets = ASSET_TYPES.map((type) => ({ type, value: t[type] })).filter((x) => x.value > 0)
  return { assets, totalAssets: sum(assets.map((a) => a.value)), liabilities: t.mortgage }
}

export function yearEnd(view: View) {
  const years = [...new Set(MONTHS.map((m) => Number(m.slice(0, 4))))]
  return years.map((year) => {
    const dec = `${year}-12-01` as Month
    const month = dec <= LATEST_MONTH ? dec : LATEST_MONTH
    return { year: String(year), month, value: netWorthAt(view, month), partial: month !== dec }
  })
}

export function rateAt(accountId: string, month: Month) {
  const hits = returnAssumptions.filter((r) => r.accountId === accountId && r.validFrom <= month).sort((a, b) => b.validFrom.localeCompare(a.validFrom))
  return hits[0]?.rate ?? 0
}

export function expectedReturns(view: View, month: Month = LATEST_MONTH) {
  const rows = visibleAccounts(view, { includeClosed: false }).map((a) => {
    const value = balance(a.id, month) ?? 0
    const rate = rateAt(a.id, month)
    return { account: a, value, rate, expected: Math.round(value * rate) }
  })
  const expected = sum(rows.map((r) => r.expected))
  const net = sum(rows.map((r) => r.value))
  return { rows, expected, weighted: net === 0 ? 0 : expected / net }
}

/** Expected yearly return, in euros, at each month: the rates valid then. */
export function expectedReturnSeries(view: View) {
  return MONTHS.map((month) => {
    const accs = visibleAccounts(view)
    const expected = sum(accs.map((a) => Math.round((balance(a.id, month) ?? 0) * rateAt(a.id, month))))
    const net = sum(accs.map((a) => balance(a.id, month) ?? 0))
    return { month, expected, weighted: net === 0 ? 0 : expected / net }
  })
}

/** Box 3 looks at balances on 1 January. Own home and mortgage are box 1; the car is exempt. */
export function box3(view: View) {
  const years = [...new Set(MONTHS.map((m) => Number(m.slice(0, 4))))]
  return years.map((year) => {
    const t = byType(view, `${year}-01-01` as Month, () => true)
    return { year, savings: t.savings, investments: t.investments, total: t.savings + t.investments }
  })
}

export function keyFigures(view: View) {
  const nw = netWorthSeries(view)
  const last = nw.at(-1)!
  const prev = nw.at(-2)!
  const yearAgo = nw.find((p) => p.month === addMonths(LATEST_MONTH, -12))
  const liquid = liquidSeries(view).at(-1)!
  const { weighted, expected } = expectedReturns(view)
  return {
    netWorth: last.value,
    change: last.value - prev.value,
    changePct: prev.value === 0 ? 0 : (last.value - prev.value) / Math.abs(prev.value),
    yearChange: yearAgo ? last.value - yearAgo.value : 0,
    liquid: liquid.savings + liquid.investments,
    weighted,
    expected,
  }
}
