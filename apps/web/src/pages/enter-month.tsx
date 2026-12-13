import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Check, ChevronLeft, ChevronRight } from 'lucide-react'
import { addMonths, isMonth, parseEuro, type Month } from '@networth/core'
import { Link, useSearchParams } from 'react-router'
import { PageHeader } from '@/components/app-shell'
import { LedgerError, LedgerLoading } from '@/components/ledger-state'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api, ApiError, type Account, type MonthEntry } from '@/lib/api'
import { euro, monthLong, monthName, percent, signedEuro, signedPercent } from '@/lib/format'
import { currentMonth, ledgerKeys, useLedger, type Ledger } from '@/lib/ledger'
import { ownerName, TYPE_LABEL } from '@/lib/series'
import { useSession } from '@/lib/session'
import { cn } from '@/lib/utils'

const WARN_AT = 0.1

type Row = MonthEntry['accounts'][number] & { account: Account }

function parse(text: string): number | null {
  if (!text.trim()) return null
  try {
    return parseEuro(text)
  } catch {
    return Number.NaN
  }
}

/** A stored amount as it is typed: 1.234,56, or 1.234 for whole euros. Debts as what you owe. */
function asText(cents: number | null) {
  if (cents === null) return ''
  const v = Math.abs(cents) / 100
  return v.toLocaleString('nl-NL', { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 })
}

export function EnterMonth() {
  const { ledger, error } = useLedger()
  const [params] = useSearchParams()
  const asked = params.get('month')
  if (error) return <LedgerError />
  if (!ledger) return <LedgerLoading />
  const month = asked && isMonth(asked) ? asked : ledger.entry
  // Keyed by month, so typing in one month never carries over to another.
  return <MonthForm key={month} L={ledger} month={month} />
}

function MonthForm({ L, month }: { L: Ledger; month: Month }) {
  const { role } = useSession()
  const queryClient = useQueryClient()
  const prev = addMonths(month, -1)
  const thisMonth = currentMonth()
  const entry = useQuery({ queryKey: ['month', month], queryFn: () => api<MonthEntry>(`/months/${month}`) })
  const [values, setValues] = useState<Record<string, string>>({})
  const [savedAt, setSavedAt] = useState<number>()

  const rows: Row[] = useMemo(
    () =>
      (entry.data?.accounts ?? []).flatMap((r) => {
        const account = L.accounts.find((a) => a.id === r.accountId)
        return account ? [{ ...r, account }] : []
      }),
    [entry.data, L.accounts],
  )

  const text = (r: Row) => values[r.accountId] ?? asText(r.valueCents)
  const parsed = useMemo(() => {
    const out: Record<string, number | null> = {}
    for (const r of rows) {
      const v = parse(values[r.accountId] ?? asText(r.valueCents))
      // Debts are typed as what you still owe; they are stored negative.
      out[r.accountId] = v != null && !Number.isNaN(v) && r.kind === 'liability' ? -Math.abs(v) : v
    }
    return out
  }, [rows, values])

  const save = useMutation({
    mutationFn: (balances: { accountId: string; valueCents: number }[]) => api('/balances', { method: 'PUT', body: { month, balances } }),
    onSuccess: async () => {
      setValues({})
      setSavedAt(Date.now())
      await Promise.all(ledgerKeys.map((queryKey) => queryClient.invalidateQueries({ queryKey })))
    },
  })

  if (entry.error) return <LedgerError />
  if (!entry.data) return <LedgerLoading />

  const readOnly = role === 'viewer'
  const entered = rows.filter((r) => parsed[r.accountId] != null && !Number.isNaN(parsed[r.accountId]))
  const invalid = rows.filter((r) => Number.isNaN(parsed[r.accountId]))
  const changed = entered.filter((r) => parsed[r.accountId] !== r.valueCents)
  // An amount that can't be read yet counts like one not entered: at last month's balance.
  const usable = (r: Row) => (entered.includes(r) ? parsed[r.accountId]! : null)
  const total = rows.reduce((s, r) => s + (usable(r) ?? r.previousCents ?? 0), 0)
  const prevTotal = rows.reduce((s, r) => s + (r.previousCents ?? 0), 0)
  const missing = rows.length - entered.length

  const groups = [
    { title: 'Shared', rows: rows.filter((r) => r.ownerUserId === null) },
    { title: 'Yours', rows: rows.filter((r) => r.ownerUserId !== null) },
  ].filter((g) => g.rows.length)

  return (
    <>
      <PageHeader
        title={monthLong(month)}
        description={`Enter what each account held at the end of ${monthName(month)}, and what you still owe on debts. Changes show their effect on net worth.`}
        actions={
          <nav aria-label="Other months" className="flex gap-1">
            <Button asChild variant="outline" size="sm">
              <Link to={`/enter?month=${prev}`}>
                <ChevronLeft /> {monthName(prev)}
              </Link>
            </Button>
            {month < thisMonth && (
              <Button asChild variant="outline" size="sm">
                <Link to={`/enter?month=${addMonths(month, 1)}`}>
                  {monthName(addMonths(month, 1))} <ChevronRight />
                </Link>
              </Button>
            )}
          </nav>
        }
      />

      {rows.length === 0 ? (
        <div className="max-w-xl">
          <p className="text-muted-foreground">There are no open accounts in {monthName(month)} to enter.</p>
          {!readOnly && (
            <Button asChild variant="outline" className="mt-4">
              <Link to="/accounts">Add an account</Link>
            </Button>
          )}
        </div>
      ) : (
        <>
          <div className="mb-8 max-w-3xl">
            <div className="flex items-baseline justify-between text-sm">
              <span>
                <span className="font-semibold tabular-nums">{entered.length}</span> of {rows.length} accounts entered
              </span>
              {missing === 0 && invalid.length === 0 && <span className="text-muted-foreground">Month complete</span>}
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-secondary" aria-hidden="true">
              <div className="h-full rounded-full bg-now transition-[width] duration-300" style={{ width: `${(entered.length / rows.length) * 100}%` }} />
            </div>
          </div>

          <form
            className="max-w-3xl"
            onSubmit={(e) => {
              e.preventDefault()
              if (readOnly || invalid.length || !changed.length) return
              save.mutate(changed.map((r) => ({ accountId: r.accountId, valueCents: parsed[r.accountId]! })))
            }}
          >
            {groups.map((g) => (
              <fieldset key={g.title} className="mb-10" disabled={readOnly}>
                <legend className="mb-2 text-lg font-semibold tracking-tight">{g.title}</legend>
                <div className="hidden grid-cols-[1fr_8rem_11rem] gap-4 border-b pb-2 text-sm text-muted-foreground sm:grid">
                  <span>Account</span>
                  <span className="text-right">{monthName(prev)}</span>
                  <span className="text-right">{monthName(month)}</span>
                </div>
                {g.rows.map((r) => (
                  <EntryRow
                    key={r.accountId}
                    L={L}
                    row={r}
                    prevLabel={monthName(prev)}
                    text={text(r)}
                    value={parsed[r.accountId] ?? null}
                    by={r.enteredBy && r.enteredBy !== L.meId && values[r.accountId] === undefined ? L.memberName(r.enteredBy) : undefined}
                    onChange={(t) => {
                      setSavedAt(undefined)
                      save.reset()
                      setValues((v) => ({ ...v, [r.accountId]: t }))
                    }}
                  />
                ))}
              </fieldset>
            ))}

            <div className="sticky bottom-[4.25rem] z-10 -mx-4 flex items-center justify-between gap-4 border-t bg-background/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 sm:py-4 lg:bottom-0">
              <div>
                <p className="hidden text-sm text-muted-foreground sm:block">Net worth for {monthName(month)}</p>
                <p className="text-xl figure font-semibold tabular-nums sm:text-2xl">
                  {euro(total)} <span className="block text-sm font-normal text-muted-foreground sm:inline sm:text-base">{signedEuro(total - prevTotal)}</span>
                </p>
                {missing > 0 && (
                  <p className="mt-1 hidden text-xs text-muted-foreground sm:block">Accounts not entered yet count at {monthName(prev)}'s balance.</p>
                )}
                {save.error && (
                  <p role="alert" className="mt-1 text-sm text-loss">
                    {save.error instanceof ApiError ? save.error.message : 'Could not reach the server. Nothing was saved.'}
                  </p>
                )}
              </div>
              {readOnly ? (
                <p className="text-sm text-muted-foreground">Viewers can look but not change anything.</p>
              ) : savedAt && !changed.length ? (
                <output className="flex items-center gap-2 font-medium text-gain">
                  <Check className="size-5" /> {monthName(month)} saved
                </output>
              ) : (
                <Button
                  type="submit"
                  size="lg"
                  disabled={!changed.length || invalid.length > 0 || save.isPending}
                  className="bg-now text-now-foreground hover:bg-now/90"
                >
                  {save.isPending ? 'Saving…' : `Save ${monthName(month)}`}
                </Button>
              )}
            </div>
          </form>
        </>
      )}
    </>
  )
}

function EntryRow({
  L,
  row,
  prevLabel,
  text,
  value,
  by,
  onChange,
}: {
  L: Ledger
  row: Row
  prevLabel: string
  text: string
  value: number | null
  by?: string
  onChange: (t: string) => void
}) {
  const { account } = row
  const prev = row.previousCents
  const id = `bal-${account.id}`
  const bad = value != null && Number.isNaN(value)
  const diff = value != null && !bad && prev != null ? value - prev : null
  const rel = diff != null && prev ? diff / Math.abs(prev) : 0
  const unusual = diff != null && Math.abs(rel) > WARN_AT
  const owner = ownerName(L, account)
  const details = [account.institution, TYPE_LABEL[account.type].toLowerCase(), account.ownerUserId !== null && owner !== 'You' ? owner : null]

  return (
    <div className="grid grid-cols-[1fr_auto] items-start gap-x-4 gap-y-1 border-b py-3 sm:grid-cols-[1fr_8rem_11rem]">
      <label htmlFor={id} className="min-w-0">
        <span className="font-medium">{account.name}</span>
        <span className="block text-sm text-muted-foreground">{details.filter(Boolean).join(', ')}</span>
      </label>
      <p className="hidden pt-2 text-right text-sm text-muted-foreground tabular-nums sm:block">{prev == null ? '–' : euro(Math.abs(prev))}</p>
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
          ) : null}
          {by && !bad && <span className="block text-muted-foreground">Entered by {by.split(' ')[0]}</span>}
        </p>
      </div>
      <p className="text-sm text-muted-foreground tabular-nums sm:hidden">
        {prevLabel}: {prev == null ? '–' : euro(Math.abs(prev))}
      </p>
    </div>
  )
}
