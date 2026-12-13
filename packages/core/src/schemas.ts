import { z } from 'zod'
import { isMonth } from './month'

export const accountType = z.enum(['savings', 'investments', 'property', 'car', 'mortgage'])
export const accountKind = z.enum(['asset', 'liability'])
export const balanceSource = z.enum(['manual', 'import', 'price', 'schedule'])
export const role = z.enum(['owner', 'member', 'viewer'])

export const monthSchema = z.string().refine(isMonth, 'Expected the first day of a month, e.g. 2026-12-01')

const cents = z.number().int().refine(Number.isSafeInteger, 'Amount is too large')

const accountFields = z.object({
  name: z.string().trim().min(1).max(100),
  institution: z.string().trim().max(100).nullable(),
  type: accountType,
  liquid: z.boolean(),
  kind: accountKind,
  /** null = shared with the household */
  ownerUserId: z.string().nullable(),
})

export const accountInput = accountFields.extend({ institution: accountFields.shape.institution.default(null) })
export type AccountInput = z.infer<typeof accountInput>

/** Any subset of the fields; closedMonth closes the account, null opens it again. */
export const accountPatch = accountFields
  .extend({
    sort: z.number().int().min(0).max(10_000),
    closedMonth: monthSchema.nullable(),
  })
  .partial()
  .refine((v) => Object.values(v).some((x) => x !== undefined), 'Nothing to change')
export type AccountPatch = z.infer<typeof accountPatch>

/** Annual rate as a fraction: 0.0225 = 2.25%. A car loses value, so it can be negative. */
export const rateInput = z.object({
  annualRate: z.number().gt(-1, 'A rate must be above -100%').lte(1, 'A rate must be at most 100%'),
})

export const balanceInput = z.object({
  accountId: z.string(),
  month: monthSchema,
  /** Liabilities are negative, so net worth is a plain sum. */
  valueCents: cents,
  note: z.string().trim().max(500).optional(),
})
export type BalanceInput = z.infer<typeof balanceInput>

/** One monthly entry: balances for one month, usually every active account. */
export const monthlyEntryInput = z.object({
  month: monthSchema,
  balances: z
    .array(balanceInput.omit({ month: true }))
    .min(1)
    .max(200)
    .refine((rows) => new Set(rows.map((r) => r.accountId)).size === rows.length, 'Each account can appear only once'),
})
export type MonthlyEntryInput = z.infer<typeof monthlyEntryInput>

/** Reserved cash: a fixed amount, or a start amount that grows each month from startMonth. */
export const bucketInput = z
  .object({
    name: z.string().trim().min(1).max(100),
    amountCents: cents.min(0),
    monthlyAccrualCents: cents.min(1).nullable().default(null),
    startMonth: monthSchema.nullable().default(null),
  })
  .refine((b) => (b.monthlyAccrualCents === null) === (b.startMonth === null), {
    message: 'A monthly amount needs a start month, and a start month needs a monthly amount',
    path: ['startMonth'],
  })
export type BucketInput = z.infer<typeof bucketInput>

export const oneOffInput = z.object({ note: z.string().trim().min(1).max(500) })

export const sheetTabs = ['data', 'totals', 'buckets', 'oneOffs'] as const
export type SheetTab = (typeof sheetTabs)[number]

/** Which tab of the V3 sheet a CSV download is, from its file name: "Vermogen tracker V3 - Data.csv". */
export function sheetTabOf(fileName: string): SheetTab | null {
  const base = fileName
    .toLowerCase()
    .replace(/\.csv$/, '')
    .replace(/\s*\(\d+\)$/, '')
  const tab = (base.includes(' - ') ? base.slice(base.lastIndexOf(' - ') + 3) : base).trim()
  if (tab === 'data') return 'data'
  if (tab === 'totals') return 'totals'
  if (tab === 'buckets') return 'buckets'
  if (['one-offs', 'one offs', 'oneoffs'].includes(tab)) return 'oneOffs'
  return null
}

const csvText = z.string().max(5_000_000, 'A CSV file can be at most 5 MB')

/** The sheet's tabs as CSV text. Data and Totals are needed; Totals is what the import is checked against. */
export const sheetImportInput = z.object({
  files: z.object({ data: csvText, totals: csvText, buckets: csvText.optional(), oneOffs: csvText.optional() }),
  dryRun: z.boolean(),
})
export type SheetImportInput = z.infer<typeof sheetImportInput>
