// cspell:words liabilty oktober
import { describe, expect, it } from 'vitest'
import { checkTotals, parseAmount, parseMonths, parseRate, parseSheet, type SheetError } from '../src/import/sheet'
import { sheetTabOf } from '@networth/core'
import { call, join, newHousehold } from './helpers'

/*
 * A small invented sheet in the shape of the CSV download: dates as the
 * Data tab shows them (" December 2026"), euro amounts with a sign and
 * thousands separators, rates as percentages. No real data.
 */
const DATA = `Date,Account,Value,Return percentage,Expected return,Absolute growth,growth percentage,Type,Liquid,Asset/Liabilty
 January 2024,Joint savings,"€10,000.00",1.50%,€12.50,,,Savings,TRUE,Asset
 January 2024,Old savings,€500.00,0.00%,€0.00,,,Savings,TRUE,Asset
 January 2024,Mortgage,"-€200,000.00",3.80%,,,,Mortgage,FALSE,Liability
 February 2024,Joint savings,"€10,250.50",1.50%,,,,Savings,TRUE,Asset
 February 2024,Old savings,€0.00,0.00%,,,,Savings,TRUE,Asset
 February 2024,Mortgage,"-€199,400.00",3.80%,,,,Mortgage,FALSE,Liability
 March 2024,Joint savings,"€10,400.00",2.10%,,,,Savings,TRUE,Asset
 March 2024,Mortgage,"-€198,800.00",3.80%,,,,Mortgage,FALSE,Liability
,,,,,,,,,
`
const TOTALS = `Date,Quarter,Value,Absolute growth,growth percentage,12M MA,12M Total,Expected return
1/1/2024,Q1,"-€189,500.00",,,,,
2/1/2024,Q1,"-€189,149.50",,,,,
3/1/2024,Q1,"-€188,400.00",,,,,
4/1/2024,Q2,€0.00,,,,,
`
const BUCKETS = `Name,Value
Summer holiday,"€3,000.00"
Next car,€0.00
`
const ONE_OFFS = `Month,Note
Feb 2024,Closed the old account
`

const FILES = { data: DATA, totals: TOTALS, buckets: BUCKETS, oneOffs: ONE_OFFS }

const importCall = (cookie: string, files: Record<string, string> = FILES, dryRun = false) => call('/import/sheet', { body: { files, dryRun }, cookie })

describe('reading the sheet', () => {
  it('reads months the way the tabs show them', () => {
    expect(parseMonths([' December 2026', 'dec 2026', 'Mrt 2025', '1 oktober 2024', '2026-12-31', '46357'])).toEqual([
      '2026-12-01',
      '2026-12-01',
      '2025-03-01',
      '2024-10-01',
      '2026-12-01',
      '2026-12-01',
    ])
    // A column decides between day-month and month-day.
    expect(parseMonths(['1/2/2024', '1/3/2024'])).toEqual(['2024-02-01', '2024-03-01'])
    expect(parseMonths(['2/1/2024', '3/1/2024'])).toEqual(['2024-02-01', '2024-03-01'])
    expect(parseMonths(['31/1/2024', '1/2/2024'])).toEqual(['2024-01-01', '2024-02-01'])
    expect(parseMonths(['', 'soon'])).toEqual([null, null])
  })

  it('reads amounts and rates in either notation', () => {
    expect(parseAmount('"€1,234.56"'.replaceAll('"', ''))).toBe(123456)
    expect(parseAmount('€ -1.234,56')).toBe(-123456)
    expect(parseAmount('-€200,000.00')).toBe(-20000000)
    expect(parseAmount('(€12.00)')).toBe(-1200)
    expect(parseRate('2.25%')).toBe(0.0225)
    expect(parseRate('2,25%')).toBe(0.0225)
    expect(parseRate('-12%')).toBe(-0.12)
    expect(parseRate('')).toBeNull()
    expect(parseRate('lots')).toBeNaN()
  })

  it('turns rows into accounts, rate history and closed accounts', () => {
    const sheet = parseSheet({ data: DATA, totals: TOTALS, buckets: BUCKETS, oneOffs: ONE_OFFS })
    expect(sheet.accounts).toEqual([
      {
        name: 'Joint savings',
        type: 'savings',
        liquid: true,
        kind: 'asset',
        closedMonth: null,
        rates: [
          { validFrom: '2024-01-01', annualRate: 0.015 },
          { validFrom: '2024-03-01', annualRate: 0.021 },
        ],
      },
      { name: 'Old savings', type: 'savings', liquid: true, kind: 'asset', closedMonth: '2024-02-01', rates: [{ validFrom: '2024-01-01', annualRate: 0 }] },
      { name: 'Mortgage', type: 'mortgage', liquid: false, kind: 'liability', closedMonth: null, rates: [{ validFrom: '2024-01-01', annualRate: 0.038 }] },
    ])
    expect(sheet.balances).toHaveLength(8)
    expect(sheet.buckets).toEqual([
      { name: 'Summer holiday', amountCents: 300000 },
      { name: 'Next car', amountCents: 0 },
    ])
    expect(sheet.oneOffs).toEqual([{ month: '2024-02-01', note: 'Closed the old account' }])
    // The April row in Totals is filled in ahead at zero, so it isn't a mismatch.
    expect(checkTotals(sheet)).toEqual({ months: 3, mismatches: [] })
  })

  it('lists every problem at once, with the row it is on', () => {
    const bad = `Date,Account,Value,Return percentage,Type,Liquid,Asset/Liabilty
 January 2024,Boat,€1.00,,Yacht,TRUE,Asset
 January 2024,Mortgage,"€200,000.00",,Mortgage,FALSE,Liability
 January 2024,Joint,€1.00,,Savings,maybe,Asset
 January 2024,Joint,€2.00,,Savings,TRUE,Asset
 sometime,Joint,€2.00,,Savings,TRUE,Asset
`
    let problems: string[] = []
    try {
      parseSheet({ data: bad, totals: TOTALS })
    } catch (error) {
      problems = (error as SheetError).problems
    }
    expect(problems).toEqual([
      'Data row 2: unknown type "Yacht" (expected savings, investments, property, car or mortgage)',
      'Data row 3: Mortgage is a liability but its value is positive',
      'Data row 4: liquid should be yes or no, not "maybe"',
      'Data row 6: can\'t read the date "sometime"',
    ])
    expect(() => parseSheet({ data: 'Date,Value\n', totals: TOTALS })).toThrow(/no "account" column/)
  })

  it('recognises the tabs by their download names', () => {
    expect(sheetTabOf('Vermogen tracker V3 - Data.csv')).toBe('data')
    expect(sheetTabOf('Vermogen tracker V3 - Totals (1).csv')).toBe('totals')
    expect(sheetTabOf('Vermogen tracker V3 - One-offs.csv')).toBe('oneOffs')
    expect(sheetTabOf('buckets.CSV')).toBe('buckets')
    expect(sheetTabOf('Vermogen tracker V3 - Dashboard.csv')).toBeNull()
  })
})

describe('importing the sheet', () => {
  it('checks first, then imports everything into an empty household in one go', async () => {
    const owner = await newHousehold('Sam')

    const dry = await importCall(owner.cookie, FILES, true)
    expect(dry.status).toBe(200)
    expect(dry.json).toMatchObject({ written: false, months: 3, from: '2024-01-01', to: '2024-03-01', balances: 8 })
    expect(dry.json!.accounts[1]).toEqual({
      name: 'Old savings',
      type: 'savings',
      liquid: true,
      kind: 'asset',
      closedMonth: '2024-02-01',
      rates: 1,
      balances: 2,
    })
    expect((await call('/accounts', { cookie: owner.cookie })).json!.accounts).toEqual([])

    expect((await importCall(owner.cookie)).json).toMatchObject({ written: true, months: 3 })
    const accounts = (await call('/accounts', { cookie: owner.cookie })).json!.accounts
    expect(accounts.map((a: { name: string; active: boolean; ownerUserId: null }) => [a.name, a.active, a.ownerUserId])).toEqual([
      ['Joint savings', true, null],
      ['Old savings', false, null],
      ['Mortgage', true, null],
    ])
    expect(accounts[0].firstMonth).toBe('2024-01-01')
    expect(accounts[0].rates).toHaveLength(2)

    const march = (await call('/months/2024-03-01', { cookie: owner.cookie })).json!
    expect(march.complete).toBe(true)
    expect(march.accounts.map((a: { valueCents: number }) => a.valueCents)).toEqual([1040000, -19880000])
    const all = (await call('/balances', { cookie: owner.cookie })).json!.balances
    expect(all).toHaveLength(8)
    expect(all.every((b: { source: string }) => b.source === 'import')).toBe(true)
    expect((await call('/buckets', { cookie: owner.cookie })).json!.buckets).toHaveLength(2)
    expect((await call('/one-off-months', { cookie: owner.cookie })).json!.oneOffMonths).toHaveLength(1)

    // Once is enough: a second import would double everything.
    const again = await importCall(owner.cookie, FILES, true)
    expect(again.status).toBe(409)
    expect(again.json!.error).toMatch(/already has accounts/)
  })

  it("writes nothing when a month doesn't match the Totals tab", async () => {
    const owner = await newHousehold('Sam')
    const res = await importCall(owner.cookie, { ...FILES, totals: TOTALS.replace('"-€189,149.50"', '"-€189,149.00"') })
    expect(res.status).toBe(422)
    expect(res.json).toEqual({
      error: "Net worth doesn't match the Totals tab. Nothing was imported.",
      mismatches: [{ month: '2024-02-01', sheetCents: -18914900, importCents: -18914950 }],
    })
    expect((await call('/accounts', { cookie: owner.cookie })).json!.accounts).toEqual([])
  })

  it('lists unreadable rows and writes nothing', async () => {
    const owner = await newHousehold('Sam')
    const res = await importCall(owner.cookie, { data: DATA.replaceAll('Mortgage,FALSE', 'Boat,FALSE'), totals: TOTALS })
    expect(res.status).toBe(422)
    expect(res.json!.problems).toHaveLength(3)
    expect(res.json!.problems[0]).toMatch(/^Data row 4: unknown type "Boat"/)
    expect((await call('/accounts', { cookie: owner.cookie })).json!.accounts).toEqual([])
    expect((await importCall(owner.cookie, { data: DATA })).status).toBe(400)
  })

  it('is for owners only, and fills only their own household', async () => {
    const owner = await newHousehold('Sam')
    const member = await join(owner.cookie, 'Noor', 'member')
    const viewer = await join(owner.cookie, 'Kim', 'viewer')
    expect((await importCall(member.cookie, FILES, true)).status).toBe(403)
    expect((await importCall(viewer.cookie)).status).toBe(403)
    expect((await importCall('')).status).toBe(401)

    const other = await newHousehold('Robin')
    expect((await importCall(other.cookie)).status).toBe(200)
    expect((await call('/accounts', { cookie: owner.cookie })).json!.accounts).toEqual([])
    expect((await call('/accounts', { cookie: member.cookie })).json!.accounts).toEqual([])
  })
})
