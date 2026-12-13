import { ArrowDownRight, ArrowUpRight, CalendarPlus } from 'lucide-react'
import { Link } from 'react-router'
import { ChartFrame } from '@/components/chart-frame'
import { CompositionBar, ExpectedReturnChart, LiquidChart, MonthlyChangeChart, NetWorthHero, YearEndChart } from '@/components/charts'
import { Button } from '@/components/ui/button'
import { LedgerError, LedgerLoading, NoBalancesYet } from '@/components/ledger-state'
import { ViewFilter } from '@/components/view-filter'
import { euro, monthLabel, monthName, percent, signedEuro, signedPercent } from '@/lib/format'
import {
  box3,
  composition,
  expectedReturns,
  expectedReturnSeries,
  keyFigures,
  liquidSeries,
  monthlyChange,
  netWorthSeries,
  ownerName,
  TYPE_LABEL,
  yearEnd,
} from '@/lib/series'
import { useUi } from '@/lib/store'
import { cn } from '@/lib/utils'
import type { Month } from '@networth/core'
import { useLedger, type Ledger } from '@/lib/ledger'
import { useSession } from '@/lib/session'

export function Overview() {
  const { ledger, error } = useLedger()
  if (error) return <LedgerError />
  if (!ledger) return <LedgerLoading />
  if (!ledger.latest) {
    return (
      <>
        <h1 className="sr-only">Overview</h1>
        <NoBalancesYet ledger={ledger} />
      </>
    )
  }
  return <Dashboard L={ledger} latest={ledger.latest} />
}

function Dashboard({ L, latest }: { L: Ledger; latest: Month }) {
  const view = useUi((s) => s.view)
  const { role } = useSession()
  const nw = netWorthSeries(L, view)
  const k = keyFigures(L, view)
  const changes = monthlyChange(L, view)
  const liquid = liquidSeries(L, view)
  const years = yearEnd(L, view)
  const comp = composition(L, view, latest)
  const returns = expectedReturns(L, view, latest)
  const returnSeries = expectedReturnSeries(L, view)
  const b3 = box3(L, view)

  return (
    <>
      <h1 className="sr-only">Overview</h1>

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <ViewFilter />
        {role !== 'viewer' && (
          <Button asChild className="bg-now text-now-foreground hover:bg-now/90">
            <Link to="/enter">
              <CalendarPlus />
              Enter {monthName(L.entry)} balances
            </Link>
          </Button>
        )}
      </div>

      <NetWorthHero data={nw} />

      <dl className="mt-8 grid grid-cols-2 gap-x-6 gap-y-6 border-t pt-6 md:grid-cols-4">
        <Figure label={`Change in ${monthName(latest)}`} value={signedEuro(k.change)} delta={k.changePct} />
        <Figure
          label="Past 12 months"
          value={k.yearChange === null ? '–' : signedEuro(k.yearChange)}
          note={k.yearChange === null ? 'Not a year of history yet' : undefined}
        />
        <Figure label="Liquid" value={euro(k.liquid)} note={k.netWorth > 0 ? `${percent(k.liquid / k.netWorth)} of net worth` : undefined} />
        <Figure label="Expected return" value={percent(k.weighted)} note={`about ${euro(k.expected)} a year`} />
      </dl>

      <div className="mt-16 grid gap-x-12 gap-y-16 lg:grid-cols-12">
        <ChartFrame
          className="lg:col-span-7"
          title="Monthly change"
          description="The last 24 months, against the average of the 12 before each."
          legend={[
            { label: 'Change', color: 'var(--series-savings)' },
            { label: '12-month average', color: 'var(--muted-foreground)', dashed: true },
          ]}
          table={{
            columns: [{ label: 'Month' }, { label: 'Change', align: 'right' }, { label: '12-month average', align: 'right' }],
            rows: changes
              .slice(-24)
              .reverse()
              .map((c) => [monthLabel(c.month), signedEuro(c.change), signedEuro(c.avg12)]),
          }}
        >
          <MonthlyChangeChart data={changes} />
        </ChartFrame>

        <ChartFrame
          className="lg:col-span-5"
          title="What it's made of"
          description={`Assets at the end of ${monthName(latest)}.`}
          table={{
            columns: [{ label: 'Type' }, { label: 'Value', align: 'right' }, { label: 'Share', align: 'right' }],
            rows: comp.assets.map((a) => [TYPE_LABEL[a.type], euro(a.value), percent(a.value / comp.totalAssets)]),
          }}
        >
          <CompositionBar assets={comp.assets} total={comp.totalAssets} />
          <dl className="mt-1 grid grid-cols-[1fr_auto_4rem] gap-3 border-t py-2 text-sm">
            <dt className="pl-[1.125rem]">Mortgage</dt>
            <dd className="text-right tabular-nums">{signedEuro(comp.liabilities)}</dd>
            <dd />
            <dt className="pl-[1.125rem] font-semibold">Net worth</dt>
            <dd className="text-right font-semibold tabular-nums">{euro(comp.totalAssets + comp.liabilities)}</dd>
            <dd />
          </dl>
        </ChartFrame>

        <ChartFrame
          className="lg:col-span-7"
          title="Liquid wealth"
          description="Money you can reach within days: savings and investments."
          legend={[
            { label: 'Savings', color: 'var(--series-savings)' },
            { label: 'Investments', color: 'var(--series-investments)' },
          ]}
          table={{
            columns: [{ label: 'Month' }, { label: 'Savings', align: 'right' }, { label: 'Investments', align: 'right' }, { label: 'Total', align: 'right' }],
            rows: [...liquid].reverse().map((d) => [monthLabel(d.month), euro(d.savings), euro(d.investments), euro(d.savings + d.investments)]),
          }}
        >
          <LiquidChart data={liquid} />
        </ChartFrame>

        <ChartFrame
          className="lg:col-span-5"
          title="End of each year"
          description={`Net worth on 31 December; ${years.at(-1)!.year} so far.`}
          table={{
            columns: [{ label: 'Year' }, { label: 'Net worth', align: 'right' }],
            rows: [...years].reverse().map((y) => [y.partial ? `${y.year} (to ${monthLabel(y.month)})` : y.year, euro(y.value)]),
          }}
        >
          <YearEndChart data={years} />
        </ChartFrame>

        <ChartFrame
          className="lg:col-span-7"
          title="Expected return"
          description="What your balances would earn in a year at the rates you set, using the rate valid each month."
          table={{
            columns: [{ label: 'Month' }, { label: 'Expected per year', align: 'right' }, { label: 'Weighted', align: 'right' }],
            rows: [...returnSeries].reverse().map((d) => [monthLabel(d.month), signedEuro(d.expected), percent(d.weighted)]),
          }}
        >
          <ExpectedReturnChart data={returnSeries} />
          <table className="mt-6 w-full text-sm">
            <caption className="sr-only">Expected return per account</caption>
            <thead className="text-muted-foreground">
              <tr className="border-b">
                <th scope="col" className="py-2 text-left font-medium">
                  Account
                </th>
                <th scope="col" className="py-2 text-right font-medium">
                  Balance
                </th>
                <th scope="col" className="py-2 text-right font-medium">
                  Rate
                </th>
                <th scope="col" className="hidden py-2 text-right font-medium sm:table-cell">
                  Per year
                </th>
              </tr>
            </thead>
            <tbody>
              {returns.rows.map((r) => (
                <tr key={r.account.id} className="border-b last:border-0">
                  <td className="py-2">
                    {r.account.name}
                    {r.account.ownerUserId !== null && <span className="ml-1.5 text-xs text-muted-foreground">{ownerName(L, r.account).toLowerCase()}</span>}
                  </td>
                  <td className="py-2 text-right tabular-nums">{euro(r.value)}</td>
                  <td className="py-2 text-right tabular-nums">{percent(r.rate)}</td>
                  <td className="hidden py-2 text-right tabular-nums sm:table-cell">{signedEuro(r.expected)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-foreground/20 font-semibold">
                <td className="py-2">Weighted</td>
                <td className="py-2 text-right text-muted-foreground">all accounts</td>
                <td className="py-2 text-right tabular-nums">{percent(returns.weighted)}</td>
                <td className="hidden py-2 text-right tabular-nums sm:table-cell">{signedEuro(returns.expected)}</td>
              </tr>
            </tfoot>
          </table>
        </ChartFrame>

        <section aria-labelledby="box3" className="lg:col-span-5">
          <h2 id="box3" className="text-lg font-semibold tracking-tight">
            On 1 January
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            The balances box 3 looks at. Your home and mortgage are box 1, the car is exempt, and no tax is worked out here.
          </p>
          <table className="mt-4 w-full text-sm">
            <thead className="text-muted-foreground">
              <tr className="border-b">
                <th scope="col" className="py-2 text-left font-medium">
                  Year
                </th>
                <th scope="col" className="py-2 text-right font-medium">
                  Savings
                </th>
                <th scope="col" className="py-2 text-right font-medium">
                  Investments
                </th>
                <th scope="col" className="py-2 text-right font-medium">
                  Total
                </th>
              </tr>
            </thead>
            <tbody>
              {[...b3].reverse().map((y) => (
                <tr key={y.year} className="border-b last:border-0">
                  <td className="py-2">{y.year}</td>
                  <td className="py-2 text-right tabular-nums">{euro(y.savings)}</td>
                  <td className="py-2 text-right tabular-nums">{euro(y.investments)}</td>
                  <td className="py-2 text-right font-medium tabular-nums">{euro(y.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </>
  )
}

function Figure({ label, value, delta, note }: { label: string; value: string; delta?: number; note?: string }) {
  const up = (delta ?? 0) >= 0
  const Arrow = up ? ArrowUpRight : ArrowDownRight
  return (
    <div>
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-2xl figure font-semibold tabular-nums sm:text-3xl">{value}</dd>
      {delta != null && (
        <dd className={cn('mt-1 flex items-center gap-0.5 text-sm tabular-nums', up ? 'text-gain' : 'text-loss')}>
          <Arrow className="size-4" aria-hidden="true" />
          {signedPercent(delta)}
          <span className="sr-only">{up ? 'up' : 'down'} on the month before</span>
        </dd>
      )}
      {note && <dd className="mt-1 text-sm text-muted-foreground">{note}</dd>}
    </div>
  )
}
