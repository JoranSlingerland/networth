// cspell:words liabilty oktober
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join as joinPath } from 'node:path'
import { describe, expect, it } from 'vitest'
import { checkTotals, parseAmount, parseMonths, parseRate, parseSheet, type SheetError } from '../src/import/sheet'
import { importSheet, readSheetFolder } from '../src/import/write'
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

function folder(files: Record<string, string>) {
  const dir = mkdtempSync(joinPath(tmpdir(), 'networth-sheet-'))
  for (const [name, text] of Object.entries(files)) writeFileSync(joinPath(dir, name), text)
  return dir
}

const sheetFolder = (overrides: Record<string, string> = {}) =>
  folder({
    'Vermogen tracker V3 - Data.csv': DATA,
    'Vermogen tracker V3 - Totals.csv': TOTALS,
    'Vermogen tracker V3 - Buckets.csv': BUCKETS,
    'Vermogen tracker V3 - One-offs.csv': ONE_OFFS,
    ...overrides,
  })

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

  it('finds the tabs in a folder of downloads', () => {
    const files = readSheetFolder(sheetFolder())
    expect(files.data).toBe(DATA)
    expect(files.oneOffs).toBe(ONE_OFFS)
    expect(() => readSheetFolder(folder({ 'Data.csv': DATA }))).toThrow(/No Totals CSV/)
  })
})

describe('importing the sheet', () => {
  it('imports everything into an empty household, in one go', async () => {
    const owner = await newHousehold('Sam')
    const files = readSheetFolder(sheetFolder())

    const dry = await importSheet({ email: owner.email, files, dryRun: true })
    expect(dry).toMatchObject({ ok: true, written: false, months: 3 })
    expect((await call('/accounts', { cookie: owner.cookie })).json!.accounts).toEqual([])

    expect(await importSheet({ email: owner.email.toUpperCase(), files })).toMatchObject({ ok: true, written: true })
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
    expect(await importSheet({ email: owner.email, files })).toMatchObject({ ok: false, reason: expect.stringMatching(/already has accounts/) })
  })

  it("writes nothing when a month doesn't match the Totals tab", async () => {
    const owner = await newHousehold('Sam')
    const totals = TOTALS.replace('"-€189,149.50"', '"-€189,149.00"')
    const result = await importSheet({ email: owner.email, files: readSheetFolder(sheetFolder({ 'Vermogen tracker V3 - Totals.csv': totals })) })
    expect(result).toEqual({
      ok: false,
      reason: "Net worth doesn't match the Totals tab.",
      mismatches: [{ month: '2024-02-01', sheetCents: -18914900, importCents: -18914950 }],
    })
    expect((await call('/accounts', { cookie: owner.cookie })).json!.accounts).toEqual([])
  })

  it('is for owners only, and only for their own household', async () => {
    const owner = await newHousehold('Sam')
    const files = readSheetFolder(sheetFolder())
    const noorEmail = `noor.import.${Date.now()}@example.nl`
    const invite = await call('/household/invites', { body: { role: 'member' }, cookie: owner.cookie })
    await call('/auth/invite/accept', { body: { token: invite.json!.url.split('/invite/')[1], name: 'Noor', email: noorEmail } })
    expect(await importSheet({ email: noorEmail, files })).toMatchObject({ ok: false, reason: expect.stringMatching(/owner/) })
    expect(await importSheet({ email: 'nobody@example.nl', files })).toMatchObject({ ok: false })

    const other = await newHousehold('Robin')
    await importSheet({ email: other.email, files })
    expect((await call('/accounts', { cookie: owner.cookie })).json!.accounts).toEqual([])
    const member = await join(other.cookie, 'Kim', 'member')
    expect((await call('/accounts', { cookie: member.cookie })).json!.accounts).toHaveLength(3)
  })
})
