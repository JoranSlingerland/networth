import { describe, expect, it } from 'vitest'
import type { Account, BalanceRow } from './api'
import { buildLedger } from './ledger'
import { expectedReturns, keyFigures, monthlyChange, netWorthSeries, rateAt, visibleAccounts } from './series'

/* An invented household: two shared accounts, one of your own, one closed. */
const account = (id: string, over: Partial<Account> = {}): Account => ({
  id,
  name: id,
  institution: null,
  type: 'savings',
  liquid: true,
  kind: 'asset',
  ownerUserId: null,
  active: true,
  closedMonth: null,
  sort: 0,
  firstMonth: '2026-01-01',
  rates: [],
  ...over,
})
const row = (accountId: string, month: string, valueCents: number): BalanceRow => ({
  accountId,
  month,
  valueCents,
  source: 'manual',
  note: null,
  enteredBy: null,
})

const accounts = [
  account('joint', {
    rates: [
      { validFrom: '2026-01-01', annualRate: 0.01 },
      { validFrom: '2026-03-01', annualRate: 0.02 },
    ],
  }),
  account('mortgage', { type: 'mortgage', kind: 'liability', liquid: false }),
  account('mine', { ownerUserId: 'me', firstMonth: '2026-02-01' }),
  account('old', { active: false, closedMonth: '2026-02-01' }),
]
const balances = [
  ...['01', '02', '03', '04'].map((m, i) => row('joint', `2026-${m}-01`, 1000_00 + i * 100_00)),
  ...['01', '02', '03', '04'].map((m) => row('mortgage', `2026-${m}-01`, -500_00)),
  row('mine', '2026-02-01', 50_00),
  row('mine', '2026-03-01', 60_00),
  row('old', '2026-01-01', 10_00),
  row('old', '2026-02-01', 0),
]
const ledger = (today = new Date(Date.UTC(2026, 5, 15))) =>
  buildLedger({ accounts, balances, oneOffs: [{ month: '2026-03-01', note: 'Bonus' }], members: [], meId: 'me', today })

describe('ledger', () => {
  it('ends at the latest month where every open account has a balance', () => {
    const L = ledger()
    // April lacks "mine", so March is the latest complete month.
    expect(L.latest).toBe('2026-03-01')
    expect(L.months).toEqual(['2026-01-01', '2026-02-01', '2026-03-01'])
    // A closed account no longer counts after its closing month.
    expect(L.balance('old', '2026-03-01')).toBeUndefined()
  })

  it('asks for the month after the latest complete one, never a future month', () => {
    expect(ledger().entry).toBe('2026-04-01')
    expect(ledger(new Date(Date.UTC(2026, 2, 20))).entry).toBe('2026-03-01')
    const empty = buildLedger({ accounts: [], balances: [], oneOffs: [], members: [], meId: 'me', today: new Date(Date.UTC(2026, 11, 13)) })
    expect(empty).toMatchObject({ latest: null, months: [], entry: '2026-12-01' })
  })
})

describe('series', () => {
  const L = ledger()

  it('sums net worth per month, liabilities negative', () => {
    expect(netWorthSeries(L, 'all').map((p) => p.value)).toEqual([510_00, 650_00, 760_00])
    expect(netWorthSeries(L, 'mine').map((p) => p.value)).toEqual([0, 50_00, 60_00])
    expect(visibleAccounts(L, 'shared').map((a) => a.id)).toEqual(['joint', 'mortgage', 'old'])
  })

  it('keeps one-off months out of the average but not out of the change', () => {
    const changes = monthlyChange(L, 'all')
    expect(changes.map((c) => [c.change, c.oneOff, c.avg12])).toEqual([
      [140_00, false, 140_00],
      [110_00, true, 140_00],
    ])
  })

  it('uses the rate valid in each month', () => {
    const joint = accounts[0]!
    expect(rateAt(joint, '2026-02-01')).toBe(0.01)
    expect(rateAt(joint, '2026-03-01')).toBe(0.02)
    expect(rateAt(joint, '2025-12-01')).toBe(0)
    expect(expectedReturns(L, 'all', '2026-03-01').expected).toBe(24_00)
  })

  it('works out the headline figures for the latest month', () => {
    expect(keyFigures(L, 'all')).toMatchObject({ netWorth: 760_00, change: 110_00, yearChange: null, liquid: 1260_00 })
  })
})
