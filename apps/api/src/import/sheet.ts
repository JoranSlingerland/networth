// cspell:words belegging beleggingen bezitting huis hypotheek liabilty liquide maand naam notitie oktober omschrijving oneoffs rekening rendement schuld spaarrekening sparen waarde woning
import { parseEuro, toMonth, type Month } from '@networth/core'
import Papa from 'papaparse'

/*
 * Reads the CSV export of the Vermogen tracker V3 sheet: the Data, Buckets,
 * One-offs and Totals tabs, each downloaded as CSV. Pure functions, no
 * database: the result is checked against the Totals tab before anything
 * is written.
 *
 * Data:     Date, Account, Value, Return percentage, …, Type, Liquid, Asset/Liabilty
 * Buckets:  Name, Value
 * One-offs: Month, Note
 * Totals:   Date, …, Value (net worth that month)
 */

export type AccountType = 'savings' | 'investments' | 'property' | 'car' | 'mortgage'
export type Kind = 'asset' | 'liability'

export type SheetAccount = {
  name: string
  type: AccountType
  liquid: boolean
  kind: Kind
  /** Last month with a balance, when that is before the sheet's latest month */
  closedMonth: Month | null
  rates: { validFrom: Month; annualRate: number }[]
}

export type Sheet = {
  accounts: SheetAccount[]
  balances: { account: string; month: Month; valueCents: number }[]
  buckets: { name: string; amountCents: number }[]
  oneOffs: { month: Month; note: string }[]
  /** Net worth per month from the Totals tab */
  totals: Map<Month, number>
}

export class SheetError extends Error {
  constructor(readonly problems: string[]) {
    super(problems.join('\n'))
  }
}

const MONTHS: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  maa: 3,
  mrt: 3,
  apr: 4,
  may: 5,
  mei: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  oct: 10,
  okt: 10,
  nov: 11,
  dec: 12,
}

const month = (y: number, m: number) => toMonth(new Date(Date.UTC(y, m - 1, 1)))

/**
 * Turns the dates of one column into months. Month names ("December 2026",
 * "dec 2026", Dutch too), ISO dates and Sheets serial numbers are clear.
 * For 1/12/2026 the whole column decides: day-month unless a value only
 * makes sense as month-day, or month-day puts every date on the 1st.
 */
export function parseMonths(values: string[]): (Month | null)[] {
  const numeric: [number, number, number][] = []
  for (const v of values) {
    const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(v.trim())
    if (m) numeric.push([Number(m[1]), Number(m[2]), Number(m[3])])
  }
  const dayFirst = numeric.some(([a]) => a > 12)
    ? true
    : numeric.some(([, b]) => b > 12)
      ? false
      : !(numeric.length > 0 && numeric.every(([, b]) => b === 1) && !numeric.every(([a]) => a === 1))

  return values.map((raw) => {
    const v = raw.trim().toLowerCase()
    if (!v) return null
    let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v)
    if (m) return valid(Number(m[1]), Number(m[2]))
    m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(v)
    if (m) return dayFirst ? valid(Number(m[3]), Number(m[2])) : valid(Number(m[3]), Number(m[1]))
    m = /^(?:\d{1,2}\s+)?([a-z]{3})[a-z]*\.?\s+(\d{4})$/.exec(v)
    if (m && MONTHS[m[1]!]) return month(Number(m[2]), MONTHS[m[1]!]!)
    if (/^\d{5}(\.\d+)?$/.test(v)) {
      // Days since 30 December 1899, as Sheets stores dates.
      return toMonth(new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(v)) * 86_400_000))
    }
    return null
  })
}

function valid(y: number, m: number) {
  return m >= 1 && m <= 12 && y >= 1900 ? month(y, m) : null
}

/** "2,25%" or "2.25%" is 0.0225; a bare number is already a fraction. Empty is null. */
export function parseRate(raw: string): number | null {
  const v = raw.trim().replace(/\s/g, '')
  if (!v) return null
  const percent = v.endsWith('%')
  const n = Number(v.replace('%', '').replace(',', '.'))
  if (!Number.isFinite(n)) return Number.NaN
  return Math.round((percent ? n / 100 : n) * 1e8) / 1e8
}

/** Euro amounts as the export writes them: "€1,234.56", "€ -1.234,56", "(€12.00)". */
export function parseAmount(raw: string): number {
  let v = raw.trim()
  let negative = false
  if (/^\(.*\)$/.test(v)) {
    negative = true
    v = v.slice(1, -1)
  }
  const cents: number = parseEuro(v)
  return negative ? -cents : cents
}

const TYPES: Record<string, AccountType> = {
  savings: 'savings',
  saving: 'savings',
  sparen: 'savings',
  spaarrekening: 'savings',
  cash: 'savings',
  investments: 'investments',
  investment: 'investments',
  beleggingen: 'investments',
  belegging: 'investments',
  crypto: 'investments',
  property: 'property',
  house: 'property',
  home: 'property',
  huis: 'property',
  woning: 'property',
  'real estate': 'property',
  car: 'car',
  auto: 'car',
  mortgage: 'mortgage',
  hypotheek: 'mortgage',
}
const YES = new Set(['yes', 'y', 'true', 'ja', 'j', '1', 'x', 'liquid'])
const NO = new Set(['no', 'n', 'false', 'nee', '0', 'illiquid'])
const KINDS: Record<string, Kind> = {
  asset: 'asset',
  assets: 'asset',
  bezitting: 'asset',
  liability: 'liability',
  liabilities: 'liability',
  liabilty: 'liability',
  schuld: 'liability',
}

type Rows = { header: string[]; rows: Record<string, string>[] }

function readCsv(text: string): Rows {
  const parsed = Papa.parse<string[]>(text.replace(/^﻿/, ''), { skipEmptyLines: 'greedy' })
  const [head = [], ...body] = parsed.data
  const header = head.map((h) => h.trim().toLowerCase())
  return { header, rows: body.map((cells) => Object.fromEntries(header.map((h, i) => [h, cells[i]?.trim() ?? '']))) }
}

function column(csv: Rows, tab: string, names: string[], problems: string[]) {
  const found = names.find((n) => csv.header.includes(n))
  if (!found) problems.push(`${tab}: no "${names[0]}" column (found: ${csv.header.filter(Boolean).join(', ')})`)
  return found ?? names[0]!
}

export function parseSheet(files: { data: string; buckets?: string; oneOffs?: string; totals: string }): Sheet {
  const problems: string[] = []

  // Data: one row per account per month.
  const data = readCsv(files.data)
  const col = {
    date: column(data, 'Data', ['date', 'datum'], problems),
    account: column(data, 'Data', ['account', 'rekening'], problems),
    value: column(data, 'Data', ['value', 'waarde'], problems),
    type: column(data, 'Data', ['type'], problems),
    liquid: column(data, 'Data', ['liquid', 'liquide'], problems),
    kind: column(data, 'Data', ['asset/liabilty', 'asset/liability', 'kind'], problems),
  }
  const rateCol = ['return percentage', 'return', 'rendement'].find((n) => data.header.includes(n))
  if (problems.length) throw new SheetError(problems)

  const dates = parseMonths(data.rows.map((r) => r[col.date]!))
  const accounts = new Map<string, SheetAccount & { firstRow: number; months: Month[] }>()
  const balances: Sheet['balances'] = []
  const seen = new Set<string>()
  const rateRows: { account: string; month: Month; rate: number }[] = []

  data.rows.forEach((r, i) => {
    const line = i + 2
    const name = r[col.account]!
    if (!name && !r[col.value]) return
    const m = dates[i]
    if (!m) return void problems.push(`Data row ${line}: can't read the date "${r[col.date]}"`)
    if (!name) return void problems.push(`Data row ${line}: no account name`)
    if (!r[col.value]) return void problems.push(`Data row ${line}: ${name} has no value`)

    const type = TYPES[r[col.type]!.toLowerCase()]
    const liquidRaw = r[col.liquid]!.toLowerCase()
    const liquid = YES.has(liquidRaw) ? true : NO.has(liquidRaw) ? false : undefined
    const kind = KINDS[r[col.kind]!.toLowerCase()]
    if (!type) problems.push(`Data row ${line}: unknown type "${r[col.type]}" (expected savings, investments, property, car or mortgage)`)
    if (liquid === undefined) problems.push(`Data row ${line}: liquid should be yes or no, not "${r[col.liquid]}"`)
    if (!kind) problems.push(`Data row ${line}: "${r[col.kind]}" is neither asset nor liability`)

    let valueCents: number
    try {
      valueCents = parseAmount(r[col.value]!)
    } catch {
      return void problems.push(`Data row ${line}: can't read the amount "${r[col.value]}"`)
    }
    if (!type || liquid === undefined || !kind) return

    if (kind === 'liability' && valueCents > 0) problems.push(`Data row ${line}: ${name} is a liability but its value is positive`)
    if (kind === 'asset' && valueCents < 0) problems.push(`Data row ${line}: ${name} is an asset but its value is negative`)

    const key = `${name}\u0000${m}`
    if (seen.has(key)) problems.push(`Data row ${line}: ${name} already has a value for ${m}`)
    seen.add(key)

    const existing = accounts.get(name)
    if (!existing) {
      accounts.set(name, { name, type, liquid, kind, closedMonth: null, rates: [], firstRow: line, months: [m] })
    } else {
      if (existing.type !== type || existing.liquid !== liquid || existing.kind !== kind) {
        problems.push(`Data row ${line}: ${name} has a different type, liquid or asset/liability than on row ${existing.firstRow}`)
      }
      existing.months.push(m)
    }
    balances.push({ account: name, month: m, valueCents })

    if (rateCol) {
      const rate = parseRate(r[rateCol]!)
      if (Number.isNaN(rate)) problems.push(`Data row ${line}: can't read the return percentage "${r[rateCol]}"`)
      else if (rate !== null) rateRows.push({ account: name, month: m, rate })
    }
  })
  if (!balances.length && !problems.length) problems.push('Data: no balances found')

  // Rates: keep a row only where the rate changes, so history keeps the old rates.
  const latest = balances.reduce<Month | null>((max, b) => (!max || b.month > max ? b.month : max), null)
  for (const a of accounts.values()) {
    const rates = rateRows.filter((r) => r.account === a.name).toSorted((x, y) => x.month.localeCompare(y.month))
    for (const r of rates) {
      if (a.rates.at(-1)?.annualRate !== r.rate) a.rates.push({ validFrom: r.month, annualRate: r.rate })
    }
    const last = a.months.toSorted().at(-1)!
    if (latest && last < latest) a.closedMonth = last
  }

  // Buckets: a name and a fixed amount.
  const buckets: Sheet['buckets'] = []
  if (files.buckets) {
    const csv = readCsv(files.buckets)
    const name = column(csv, 'Buckets', ['name', 'naam'], problems)
    const value = column(csv, 'Buckets', ['value', 'waarde', 'amount'], problems)
    csv.rows.forEach((r, i) => {
      if (!r[name]) return
      try {
        const amountCents = r[value] ? parseAmount(r[value]) : 0
        if (amountCents < 0) problems.push(`Buckets row ${i + 2}: ${r[name]} is negative`)
        else buckets.push({ name: r[name], amountCents })
      } catch {
        problems.push(`Buckets row ${i + 2}: can't read the amount "${r[value]}"`)
      }
    })
  }

  // One-offs: a month and why it was unusual.
  const oneOffs: Sheet['oneOffs'] = []
  if (files.oneOffs) {
    const csv = readCsv(files.oneOffs)
    const monthCol = column(csv, 'One-offs', ['month', 'maand', 'date'], problems)
    const note = column(csv, 'One-offs', ['note', 'notitie', 'omschrijving'], problems)
    const months = parseMonths(csv.rows.map((r) => r[monthCol] ?? ''))
    csv.rows.forEach((r, i) => {
      if (!r[monthCol] && !r[note]) return
      const m = months[i]
      if (!m) return void problems.push(`One-offs row ${i + 2}: can't read the month "${r[monthCol]}"`)
      if (oneOffs.some((o) => o.month === m)) return void problems.push(`One-offs row ${i + 2}: ${m} is listed twice`)
      oneOffs.push({ month: m, note: (r[note] || 'One-off').slice(0, 500) })
    })
  }

  // Totals: what the sheet says net worth was each month.
  const totals = new Map<Month, number>()
  const csv = readCsv(files.totals)
  const dateCol = column(csv, 'Totals', ['date', 'datum'], problems)
  const valueCol = column(csv, 'Totals', ['value', 'waarde', 'net worth'], problems)
  const months = parseMonths(csv.rows.map((r) => r[dateCol] ?? ''))
  csv.rows.forEach((r, i) => {
    const m = months[i]
    if (!m || !r[valueCol]) return
    try {
      totals.set(m, parseAmount(r[valueCol]))
    } catch {
      problems.push(`Totals row ${i + 2}: can't read the amount "${r[valueCol]}"`)
    }
  })

  if (problems.length) throw new SheetError(problems)
  return {
    accounts: [...accounts.values()]
      .toSorted((a, b) => a.firstRow - b.firstRow)
      .map((a) => ({ name: a.name, type: a.type, liquid: a.liquid, kind: a.kind, closedMonth: a.closedMonth, rates: a.rates })),
    balances,
    buckets,
    oneOffs,
    totals,
  }
}

/**
 * Compares net worth per month with the Totals tab. Every month with
 * balances must match to the cent; a month the sheet totals at zero
 * without balances is a row filled in ahead and is skipped.
 */
export function checkTotals(sheet: Sheet) {
  const sums = new Map<Month, number>()
  for (const b of sheet.balances) sums.set(b.month, (sums.get(b.month) ?? 0) + b.valueCents)
  const mismatches: { month: Month; sheetCents: number | null; importCents: number }[] = []
  for (const [m, sum] of sums) {
    const total = sheet.totals.get(m)
    if (total === undefined || Math.abs(total - sum) > 1) mismatches.push({ month: m, sheetCents: total ?? null, importCents: sum })
  }
  for (const [m, total] of sheet.totals) {
    if (!sums.has(m) && total !== 0) mismatches.push({ month: m, sheetCents: total, importCents: 0 })
  }
  return { months: sums.size, mismatches: mismatches.toSorted((a, b) => a.month.localeCompare(b.month)) }
}
