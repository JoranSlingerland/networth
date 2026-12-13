/*
 * Fictional household for the non-functional UI. Every name and amount is
 * invented; nothing here is real data. Replaced by the API in phase 1.
 */
import { addMonths, type Month } from '@networth/core'

export type AccountType = 'savings' | 'investments' | 'property' | 'car' | 'mortgage'
export type Role = 'owner' | 'member' | 'viewer'

export interface Member {
  id: string
  name: string
  email: string
  role: Role
  passkeys: number
  you?: boolean
}

export interface Account {
  id: string
  name: string
  institution: string
  type: AccountType
  liquid: boolean
  kind: 'asset' | 'liability'
  /** null = shared with the household */
  ownerId: string | null
  active: boolean
  opened: Month
  closed?: Month
}

export interface ReturnAssumption {
  accountId: string
  validFrom: Month
  /** Annual rate as a fraction */
  rate: number
}

export interface Bucket {
  id: string
  name: string
  amountCents: number
  monthlyCents?: number
  since?: Month
}

export interface OneOffMonth {
  month: Month
  note: string
}

export const household = { name: 'Huis aan de gracht' }

export const members: Member[] = [
  { id: 'sam', name: 'Sam de Vries', email: 'sam@example.nl', role: 'owner', passkeys: 2, you: true },
  { id: 'noor', name: 'Noor Bakker', email: 'noor@example.nl', role: 'member', passkeys: 1 },
]

export const pendingInvites = [{ id: 'inv1', role: 'viewer' as Role, created: '2026-12-02', expires: '2026-12-09', note: 'Expired' }]

export const accounts: Account[] = [
  {
    id: 'joint',
    name: 'Joint savings',
    institution: 'Spaarbank',
    type: 'savings',
    liquid: true,
    kind: 'asset',
    ownerId: null,
    active: true,
    opened: '2020-01-01',
  },
  {
    id: 'buffer',
    name: 'Emergency fund',
    institution: 'Spaarbank',
    type: 'savings',
    liquid: true,
    kind: 'asset',
    ownerId: null,
    active: true,
    opened: '2020-01-01',
  },
  {
    id: 'sam-sav',
    name: 'Savings',
    institution: 'Online bank',
    type: 'savings',
    liquid: true,
    kind: 'asset',
    ownerId: 'sam',
    active: true,
    opened: '2020-01-01',
  },
  {
    id: 'noor-sav',
    name: 'Savings',
    institution: 'Online bank',
    type: 'savings',
    liquid: true,
    kind: 'asset',
    ownerId: 'noor',
    active: true,
    opened: '2020-01-01',
  },
  {
    id: 'old',
    name: 'Old savings',
    institution: 'Neobank',
    type: 'savings',
    liquid: true,
    kind: 'asset',
    ownerId: 'sam',
    active: false,
    opened: '2020-01-01',
    closed: '2024-09-01',
  },
  {
    id: 'index',
    name: 'World index fund',
    institution: 'Broker',
    type: 'investments',
    liquid: true,
    kind: 'asset',
    ownerId: 'sam',
    active: true,
    opened: '2020-01-01',
  },
  {
    id: 'btc',
    name: 'Bitcoin',
    institution: 'Hardware wallet',
    type: 'investments',
    liquid: true,
    kind: 'asset',
    ownerId: 'noor',
    active: true,
    opened: '2021-02-01',
  },
  { id: 'house', name: 'House', institution: 'WOZ value', type: 'property', liquid: false, kind: 'asset', ownerId: null, active: true, opened: '2022-06-01' },
  { id: 'car', name: 'Car', institution: 'Market value', type: 'car', liquid: false, kind: 'asset', ownerId: null, active: true, opened: '2021-03-01' },
  {
    id: 'mortgage',
    name: 'Mortgage',
    institution: 'Annuity, 30 years',
    type: 'mortgage',
    liquid: false,
    kind: 'liability',
    ownerId: null,
    active: true,
    opened: '2022-06-01',
  },
]

export const returnAssumptions: ReturnAssumption[] = [
  { accountId: 'joint', validFrom: '2020-01-01', rate: 0.0025 },
  { accountId: 'joint', validFrom: '2023-04-01', rate: 0.015 },
  { accountId: 'joint', validFrom: '2024-01-01', rate: 0.021 },
  { accountId: 'buffer', validFrom: '2020-01-01', rate: 0.0025 },
  { accountId: 'buffer', validFrom: '2024-01-01', rate: 0.019 },
  { accountId: 'sam-sav', validFrom: '2020-01-01', rate: 0.001 },
  { accountId: 'sam-sav', validFrom: '2023-07-01', rate: 0.0225 },
  { accountId: 'noor-sav', validFrom: '2020-01-01', rate: 0.001 },
  { accountId: 'noor-sav', validFrom: '2023-07-01', rate: 0.0225 },
  { accountId: 'old', validFrom: '2020-01-01', rate: 0 },
  { accountId: 'index', validFrom: '2020-01-01', rate: 0.07 },
  { accountId: 'btc', validFrom: '2021-02-01', rate: 0.05 },
  { accountId: 'house', validFrom: '2022-06-01', rate: 0.03 },
  { accountId: 'car', validFrom: '2021-03-01', rate: -0.12 },
  { accountId: 'mortgage', validFrom: '2022-06-01', rate: 0.038 },
]

export const buckets: Bucket[] = [
  { id: 'car-fund', name: 'Next car', amountCents: 0, monthlyCents: 20000, since: '2024-01-01' },
  { id: 'holiday', name: 'Summer holiday', amountCents: 300000 },
  { id: 'tax', name: 'Tax return reserve', amountCents: 150000 },
]

export const oneOffMonths: OneOffMonth[] = [
  { month: '2022-06-01', note: 'Bought the house: savings into the down payment' },
  { month: '2023-12-01', note: 'Year-end bonus' },
  { month: '2025-08-01', note: 'New kitchen' },
]

/** Today is in December 2026; November is the latest complete month. */
export const FIRST_MONTH: Month = '2020-01-01'
export const LATEST_MONTH: Month = '2026-11-01'
export const ENTRY_MONTH: Month = '2026-12-01'

export function monthsBetween(from: Month, to: Month): Month[] {
  const out: Month[] = []
  for (let m = from; m <= to; m = addMonths(m, 1)) out.push(m)
  return out
}

export const MONTHS = monthsBetween(FIRST_MONTH, LATEST_MONTH)

// Deterministic noise, so the mock looks the same on every load.
function rng(seed: number) {
  let s = seed
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296
    return s / 4294967296
  }
}

const euros = (n: number) => Math.round(n * 100)

function simulate(account: Account): Map<Month, number> {
  const rand = rng(account.id.split('').reduce((a, c) => a + c.charCodeAt(0), 7))
  const out = new Map<Month, number>()
  let v = 0
  MONTHS.forEach((m, i) => {
    if (m < account.opened || (account.closed && m > account.closed)) return
    const noise = rand() - 0.5
    switch (account.id) {
      case 'joint':
        v = i === 0 ? 14200 : v + 420 + noise * 300 - (m === '2022-06-01' ? 21000 : 0) - (m === '2025-08-01' ? 9500 : 0) + (m === '2023-12-01' ? 4000 : 0)
        break
      case 'buffer':
        v = i === 0 ? 6000 : Math.min(v + 110 + noise * 40, 15000)
        break
      case 'sam-sav':
        v = i === 0 ? 3100 : Math.max(v + 160 + noise * 400 - (m === '2022-06-01' ? 7000 : 0), 400)
        break
      case 'noor-sav':
        v = i === 0 ? 4800 : Math.max(v + 190 + noise * 350 - (m === '2022-06-01' ? 6000 : 0), 600)
        break
      case 'old':
        v = i === 0 ? 2600 : m === account.closed ? 0 : v + noise * 60
        break
      case 'index': {
        const drift = m >= '2022-01-01' && m < '2022-10-01' ? -0.022 : 0.008
        v = i === 0 ? 5200 : v * (1 + drift + noise * 0.05) + 350
        break
      }
      case 'btc': {
        const t = i / MONTHS.length
        v = m === account.opened ? 1500 : Math.max(v * (1 + Math.sin(t * 14) * 0.06 + noise * 0.14) + 50, 300)
        break
      }
      case 'house':
        v = m === account.opened ? 395000 : v * (1 + 0.0035 + noise * 0.004)
        break
      case 'car':
        v = m === account.opened ? 21500 : v * (1 - 0.0105)
        break
      case 'mortgage':
        v = m === account.opened ? -352000 : v + 640 + i * 1.2
        break
    }
    out.set(m, euros(v))
  })
  return out
}

/** Balances in cents per account per month. Liabilities are negative. */
export const balances: Record<string, Map<Month, number>> = Object.fromEntries(accounts.map((a) => [a.id, simulate(a)]))

export function balance(accountId: string, month: Month): number | undefined {
  return balances[accountId]?.get(month)
}
