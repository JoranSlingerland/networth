import { useMemo, useState } from 'react'
import { Area, ComposedChart, CartesianGrid, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { PageHeader } from '@/components/app-shell'
import { DataTable } from '@/components/chart-frame'
import { tipFor } from '@/lib/tooltip'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { euro, euroAxis, percent } from '@/lib/format'
import { LedgerError, LedgerLoading, NoBalancesYet } from '@/components/ledger-state'
import { useLedger, type Ledger } from '@/lib/ledger'
import { expectedReturns, keyFigures } from '@/lib/series'

const axisTick = { fill: 'var(--muted-foreground)', fontSize: 12 }
const SPREAD = 0.025

function project(start: number, monthly: number, rate: number, years: number) {
  const out = [start]
  let v = start
  for (let y = 1; y <= years; y++) {
    v = v * (1 + rate) + monthly * 12
    out.push(Math.round(v))
  }
  return out
}

export function Planner() {
  const { ledger, error } = useLedger()
  if (error) return <LedgerError />
  if (!ledger) return <LedgerLoading />
  if (!ledger.latest) {
    return (
      <>
        <PageHeader title="Planner" />
        <NoBalancesYet ledger={ledger} />
      </>
    )
  }
  return <Plan L={ledger} />
}

function Plan({ L }: { L: Ledger }) {
  const k = keyFigures(L, 'all')
  const base = expectedReturns(L, 'all', L.latest!).weighted
  const [monthly, setMonthly] = useState('750')
  const [rate, setRate] = useState((Math.round(base * 1000) / 10).toLocaleString('nl-NL'))
  const [years, setYears] = useState('15')

  const n = Math.min(Math.max(Number(years) || 0, 1), 40)
  const r = Number(rate.replace(',', '.')) / 100 || 0
  const m = (Number(monthly.replace(/\./g, '').replace(',', '.')) || 0) * 100

  const data = useMemo(() => {
    const mid = project(k.netWorth, m, r, n)
    const low = project(k.netWorth, m, r - SPREAD, n)
    const high = project(k.netWorth, m, r + SPREAD, n)
    const startYear = Number(L.latest!.slice(0, 4))
    return mid.map((v, i) => ({ year: String(startYear + i), mid: v, band: [low[i]!, high[i]!] as [number, number] }))
  }, [k.netWorth, m, r, n, L.latest])
  const end = data.at(-1)!

  return (
    <>
      <PageHeader
        title="Planner"
        description="Where your net worth could go at your own pace and rate. A preview: saved scenarios and goals arrive in phase 2."
      />

      <div className="grid gap-10 lg:grid-cols-[18rem_1fr]">
        <form className="grid content-start gap-5" onSubmit={(e) => e.preventDefault()}>
          <div className="grid gap-2">
            <Label htmlFor="p-monthly">Added each month</Label>
            <div className="relative">
              <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground">€</span>
              <Input id="p-monthly" inputMode="decimal" value={monthly} onChange={(e) => setMonthly(e.target.value)} className="pl-7 tabular-nums" />
            </div>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="p-rate">Yearly return</Label>
            <div className="relative">
              <Input id="p-rate" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} className="pr-7 tabular-nums" />
              <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-muted-foreground">%</span>
            </div>
            <p className="text-xs text-muted-foreground">Your weighted expected return is {percent(base)}.</p>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="p-years">Years ahead</Label>
            <Input id="p-years" type="number" min={1} max={40} value={years} onChange={(e) => setYears(e.target.value)} className="tabular-nums" />
          </div>
        </form>

        <section aria-labelledby="proj" className="min-w-0">
          <h2 id="proj" className="text-sm text-muted-foreground">
            In {end.year}, at {percent(r)} a year
          </h2>
          <p className="mt-1 text-4xl figure font-semibold tabular-nums sm:text-5xl">{euro(end.mid)}</p>
          <p className="mt-2 text-sm text-muted-foreground">
            Between {euro(end.band[0])} and {euro(end.band[1])} if returns are {percent(SPREAD)} lower or higher.
          </p>

          <div className="mt-6 h-72">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
                <XAxis dataKey="year" tick={axisTick} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={24} dy={6} />
                <YAxis tickFormatter={euroAxis} tick={axisTick} tickLine={false} axisLine={false} width={72} />
                <Tooltip
                  cursor={{ stroke: 'var(--muted-foreground)', strokeWidth: 1 }}
                  content={tipFor<(typeof data)[number]>((d) => (
                    <div className="rounded-md border bg-popover px-3 py-2 text-sm shadow-lg shadow-black/5">
                      <p className="font-medium">{d.year}</p>
                      <p className="tabular-nums">{euro(d.mid)}</p>
                      <p className="text-muted-foreground tabular-nums">
                        {euro(d.band[0])} to {euro(d.band[1])}
                      </p>
                    </div>
                  ))}
                />
                <Area dataKey="band" stroke="none" fill="var(--chart-wash)" isAnimationActive={false} />
                <Line dataKey="mid" stroke="var(--primary)" strokeWidth={2} dot={false} isAnimationActive={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          <details className="mt-4">
            <summary className="cursor-pointer text-sm font-medium text-muted-foreground hover:text-foreground">Show as a table</summary>
            <div className="mt-3">
              <DataTable
                table={{
                  columns: [{ label: 'Year' }, { label: 'Expected', align: 'right' }, { label: 'Lower', align: 'right' }, { label: 'Higher', align: 'right' }],
                  rows: data.map((d) => [d.year, euro(d.mid), euro(d.band[0]), euro(d.band[1])]),
                }}
              />
            </div>
          </details>
        </section>
      </div>
    </>
  )
}
