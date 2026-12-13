import { useMemo, useState } from 'react'
import { AlertTriangle, Check } from 'lucide-react'
import { addMonths, parseEuro } from '@networth/core'
import { PageHeader } from '@/components/app-shell'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { euro, monthLong, monthName, percent, signedEuro, signedPercent } from '@/lib/format'
import { netWorthAt, ownerName, TYPE_LABEL, visibleAccounts } from '@/lib/series'
import { cn } from '@/lib/utils'
import { balance, ENTRY_MONTH, type Account } from '@/mock/household'

const PREV = addMonths(ENTRY_MONTH, -1)
const WARN_AT = 0.1

// Already entered this month, by someone else in the household.
const prefilled: Record<string, { cents: number; by: string }> = {
  house: { cents: 47_120_000, by: 'Noor' },
}

function parse(text: string): number | null {
  if (!text.trim()) return null
  try {
    return parseEuro(text)
  } catch {
    return Number.NaN
  }
}

export function EnterMonth() {
  const accounts = visibleAccounts('all', { includeClosed: false })
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(prefilled).map(([id, p]) => [id, (p.cents / 100).toLocaleString('nl-NL')])),
  )
  const [saved, setSaved] = useState(false)

  const parsed = useMemo(() => {
    const out: Record<string, number | null> = {}
    for (const a of accounts) {
      const v = parse(values[a.id] ?? '')
      // Debts are typed as what you still owe; they are stored negative.
      out[a.id] = v != null && !Number.isNaN(v) && a.kind === 'liability' ? -Math.abs(v) : v
    }
    return out
  }, [accounts, values])

  const entered = accounts.filter((a) => parsed[a.id] != null && !Number.isNaN(parsed[a.id]))
  const invalid = accounts.filter((a) => Number.isNaN(parsed[a.id]))
  const complete = entered.length === accounts.length && invalid.length === 0
  const total = accounts.reduce((s, a) => s + (parsed[a.id] ?? balance(a.id, PREV) ?? 0), 0)
  const prevTotal = netWorthAt('all', PREV)

  const groups = [
    { title: 'Shared', accounts: accounts.filter((a) => a.ownerId === null) },
    { title: 'Yours', accounts: accounts.filter((a) => a.ownerId !== null) },
  ]

  return (
    <>
      <PageHeader
        title={monthLong(ENTRY_MONTH)}
        description={`Enter what each account held at the end of ${monthName(ENTRY_MONTH)}, and what you still owe on debts. Changes show their effect on net worth.`}
      />

      <div className="mb-8 max-w-3xl">
        <div className="flex items-baseline justify-between text-sm">
          <span>
            <span className="font-semibold tabular-nums">{entered.length}</span> of {accounts.length} accounts entered
          </span>
          {complete && <span className="text-muted-foreground">Ready to save</span>}
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-secondary" aria-hidden="true">
          <div className="h-full rounded-full bg-now transition-[width] duration-300" style={{ width: `${(entered.length / accounts.length) * 100}%` }} />
        </div>
      </div>

      <form
        className="max-w-3xl"
        onSubmit={(e) => {
          e.preventDefault()
          if (complete) setSaved(true)
        }}
      >
        {groups.map((g) => (
          <fieldset key={g.title} className="mb-10">
            <legend className="mb-2 text-lg font-semibold tracking-tight">{g.title}</legend>
            <div className="hidden grid-cols-[1fr_8rem_11rem] gap-4 border-b pb-2 text-sm text-muted-foreground sm:grid">
              <span>Account</span>
              <span className="text-right">{monthName(PREV)}</span>
              <span className="text-right">{monthName(ENTRY_MONTH)}</span>
            </div>
            {g.accounts.map((a) => (
              <Row
                key={a.id}
                account={a}
                text={values[a.id] ?? ''}
                value={parsed[a.id] ?? null}
                by={prefilled[a.id]?.by}
                onChange={(t) => {
                  setSaved(false)
                  setValues((v) => ({ ...v, [a.id]: t }))
                }}
              />
            ))}
          </fieldset>
        ))}

        <div className="sticky bottom-[4.25rem] z-10 -mx-4 flex items-center justify-between gap-4 border-t bg-background/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 sm:py-4 lg:bottom-0">
          <div>
            <p className="hidden text-sm text-muted-foreground sm:block">Net worth for {monthName(ENTRY_MONTH)}</p>
            <p className="text-xl figure font-semibold tabular-nums sm:text-2xl">
              {euro(total)} <span className="block text-sm font-normal text-muted-foreground sm:inline sm:text-base">{signedEuro(total - prevTotal)}</span>
            </p>
            {!complete && <p className="mt-1 hidden text-xs text-muted-foreground sm:block">Accounts not entered yet count at {monthName(PREV)}'s balance.</p>}
          </div>
          {saved ? (
            <output className="flex items-center gap-2 font-medium text-gain">
              <Check className="size-5" /> {monthName(ENTRY_MONTH)} saved
            </output>
          ) : (
            <Button type="submit" size="lg" disabled={!complete} className="bg-now text-now-foreground hover:bg-now/90">
              Save {monthName(ENTRY_MONTH)}
            </Button>
          )}
        </div>
      </form>
    </>
  )
}

function Row({ account, text, value, by, onChange }: { account: Account; text: string; value: number | null; by?: string; onChange: (t: string) => void }) {
  const prev = balance(account.id, PREV) ?? 0
  const id = `bal-${account.id}`
  const bad = value != null && Number.isNaN(value)
  const diff = value != null && !bad ? value - prev : null
  const rel = diff != null && prev !== 0 ? diff / Math.abs(prev) : 0
  const unusual = diff != null && Math.abs(rel) > WARN_AT

  return (
    <div className="grid grid-cols-[1fr_auto] items-start gap-x-4 gap-y-1 border-b py-3 sm:grid-cols-[1fr_8rem_11rem]">
      <label htmlFor={id} className="min-w-0">
        <span className="font-medium">{account.name}</span>
        <span className="block text-sm text-muted-foreground">
          {account.institution}, {TYPE_LABEL[account.type].toLowerCase()}
          {account.ownerId !== null && ownerName(account) !== 'You' ? `, ${ownerName(account)}` : ''}
        </span>
      </label>
      <p className="hidden pt-2 text-right text-sm text-muted-foreground tabular-nums sm:block">{euro(Math.abs(prev))}</p>
      <div className="row-span-2 w-36 sm:row-span-1 sm:w-auto">
        <div className="relative">
          <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground">€</span>
          <Input
            id={id}
            inputMode="decimal"
            autoComplete="off"
            value={text}
            onChange={(e) => onChange(e.target.value)}
            aria-invalid={bad || undefined}
            aria-describedby={`${id}-note`}
            className="pl-7 text-right tabular-nums"
          />
        </div>
        <p
          id={`${id}-note`}
          className={cn('mt-1 min-h-5 text-right text-xs tabular-nums', bad ? 'text-destructive' : unusual ? 'text-now' : 'text-muted-foreground')}
        >
          {bad ? (
            'Use an amount like 1.234,56'
          ) : diff != null ? (
            <span className="inline-flex items-center gap-1">
              {unusual && <AlertTriangle className="size-3.5" aria-hidden="true" />}
              {signedEuro(diff)} ({signedPercent(rel)}){unusual && <span className="sr-only">, more than {percent(WARN_AT)} change: check the amount</span>}
            </span>
          ) : by ? null : (
            ''
          )}
          {by && !bad && <span className="block text-muted-foreground">Entered by {by}</span>}
        </p>
      </div>
      <p className="text-sm text-muted-foreground tabular-nums sm:hidden">
        {monthName(PREV)}: {euro(Math.abs(prev))}
      </p>
    </div>
  )
}
