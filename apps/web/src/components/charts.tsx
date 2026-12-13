import { useMemo, useState } from 'react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  LabelList,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { Month } from '@networth/core'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { euro, euroAxis, monthLabel, monthLong, niceScale, percent, signedEuro } from '@/lib/format'
import type { AssetType } from '@/lib/series'
import { TYPE_COLOR, TYPE_LABEL } from '@/lib/series'
import { tipFor } from '@/lib/tooltip'
import { cn } from '@/lib/utils'

const axisTick = { fill: 'var(--muted-foreground)', fontSize: 12 }
const reducedMotion = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** January of every year, for monthly x axes. */
const januaries = (data: { month: Month }[], every = 1) =>
  data.map((d) => d.month).filter((m, i, all) => m.endsWith('-01-01') && (Number(m.slice(0, 4)) - Number(all[0]!.slice(0, 4))) % every === 0)
const yearTick = (m: string) => m.slice(0, 4)

interface TipRow {
  label: string
  value: string
  color?: string
  dashed?: boolean
}

function Tip({ title, rows }: { title: string; rows: TipRow[] }) {
  return (
    <div className="min-w-44 rounded-md border bg-popover px-3 py-2 text-sm text-popover-foreground shadow-lg shadow-black/5">
      <p className="font-medium">{title}</p>
      <dl className="mt-1 grid grid-cols-[1fr_auto] gap-x-4 gap-y-0.5">
        {rows.map((r) => (
          <div key={r.label} className="contents">
            <dt className="flex items-center gap-1.5 text-muted-foreground">
              {r.color &&
                (r.dashed ? (
                  <span className="w-3 border-t-[1.5px] border-dashed" style={{ borderColor: r.color }} />
                ) : (
                  <span className="size-2 rounded-full" style={{ background: r.color }} />
                ))}
              {r.label}
            </dt>
            <dd className="text-right tabular-nums">{r.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

/* ------------------------------------------------------------------ hero */

type Range = '1y' | '3y' | 'all'

export function NetWorthHero({ data }: { data: { month: Month; value: number }[] }) {
  const [range, setRange] = useState<Range>('all')
  const shown = useMemo(() => (range === 'all' ? data : data.slice(range === '1y' ? -13 : -37)), [data, range])
  const last = shown.at(-1)!
  const values = shown.map((d) => d.value)
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 1
  // Headroom above the line for the figure that hangs off its end.
  const { domain, ticks } = niceScale(Math.max(0, min - span * 0.05), max + span * 0.55, 5)

  return (
    <section aria-label="Net worth over time" className="relative">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Net worth at the end of <span className="text-foreground">{monthLong(last.month)}</span>
        </p>
        <ToggleGroup type="single" size="sm" value={range} onValueChange={(v) => v && setRange(v as Range)} aria-label="Time range">
          {(['1y', '3y', 'all'] as const).map((r) => (
            <ToggleGroupItem key={r} value={r} className="px-2.5 text-xs data-[state=on]:bg-secondary">
              {r === 'all' ? 'All' : r.toUpperCase()}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>

      <p className="sr-only">
        Net worth {euro(last.value)} in {monthLong(last.month)}, from {euro(shown[0]!.value)} in {monthLong(shown[0]!.month)}.
      </p>
      <div className="mt-2 h-72 sm:h-96" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={shown} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
            <XAxis
              dataKey="month"
              ticks={range === '1y' ? shown.filter((_, i) => i % 3 === 0).map((d) => d.month) : januaries(shown)}
              tickFormatter={range === '1y' ? (m: string) => monthLabel(m as Month) : yearTick}
              tick={axisTick}
              tickLine={false}
              axisLine={false}
              dy={6}
            />
            <YAxis domain={domain} ticks={ticks} tickFormatter={euroAxis} tick={axisTick} tickLine={false} axisLine={false} width={64} />
            <Tooltip
              cursor={{ stroke: 'var(--muted-foreground)', strokeWidth: 1 }}
              content={tipFor<{ month: Month; value: number }>((d) => (
                <Tip title={monthLong(d.month)} rows={[{ label: 'Net worth', value: euro(d.value) }]} />
              ))}
            />
            <Area
              type="monotone"
              dataKey="value"
              stroke="var(--primary)"
              strokeWidth={2.5}
              fill="var(--chart-wash)"
              isAnimationActive={!reducedMotion}
              animationDuration={1100}
              activeDot={{ r: 5, fill: 'var(--primary)', stroke: 'var(--background)', strokeWidth: 2 }}
              dot={(p: { cx?: number; cy?: number; index?: number }) =>
                p.index === shown.length - 1 && p.cx != null && p.cy != null ? (
                  <g key="end">
                    <text
                      x={p.cx}
                      y={p.cy - 22}
                      textAnchor="end"
                      className="fade-in-late fill-foreground figure font-semibold"
                      style={{ fontSize: 'clamp(2.5rem, 7vw, 4.75rem)' }}
                    >
                      {euro(last.value)}
                    </text>
                    <circle cx={p.cx} cy={p.cy} r={6} fill="var(--now)" stroke="var(--background)" strokeWidth={2.5} />
                  </g>
                ) : (
                  <g key={p.index} />
                )
              }
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </section>
  )
}

/* -------------------------------------------------------- monthly change */

/** A bar rounded at its data end, square at the zero line, either direction. */
function SignedBar(props: { x?: number; y?: number; width?: number; height?: number; fill?: string }) {
  const { x = 0, y = 0, width = 0, fill } = props
  const height = props.height ?? 0
  const top = Math.min(y, y + height)
  const h = Math.abs(height)
  if (h < 0.5) return null
  const r = Math.min(4, h, width / 2)
  const up = height >= 0
  const d = up
    ? `M${x},${top + h} V${top + r} Q${x},${top} ${x + r},${top} H${x + width - r} Q${x + width},${top} ${x + width},${top + r} V${top + h} Z`
    : `M${x},${top} V${top + h - r} Q${x},${top + h} ${x + r},${top + h} H${x + width - r} Q${x + width},${top + h} ${x + width},${top + h - r} V${top} Z`
  return <path d={d} fill={fill} />
}

export function MonthlyChangeChart({ data }: { data: { month: Month; change: number; avg12: number }[] }) {
  const shown = data.slice(-24)
  const lastAvg = shown.at(-1)!.avg12
  return (
    <div className="h-64">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={shown} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap={2}>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis
            dataKey="month"
            ticks={shown.filter((d) => /-(01|07)-01$/.test(d.month)).map((d) => d.month)}
            tickFormatter={(m: string) => monthLabel(m as Month)}
            tick={axisTick}
            tickLine={false}
            axisLine={false}
            dy={6}
          />
          <YAxis tickFormatter={euroAxis} tick={axisTick} tickLine={false} axisLine={false} width={64} />
          <ReferenceLine y={0} stroke="var(--muted-foreground)" strokeOpacity={0.5} />
          <Tooltip
            cursor={{ fill: 'var(--chart-wash)' }}
            content={tipFor<(typeof shown)[number]>((d) => (
              <Tip
                title={monthLong(d.month)}
                rows={[
                  { label: 'Change', value: signedEuro(d.change), color: 'var(--series-savings)' },
                  { label: '12-month average', value: signedEuro(d.avg12), color: 'var(--muted-foreground)', dashed: true },
                ]}
              />
            ))}
          />
          <Bar dataKey="change" fill="var(--series-savings)" maxBarSize={24} shape={SignedBar} isAnimationActive={false} />
          <Line
            dataKey="avg12"
            stroke="var(--muted-foreground)"
            strokeWidth={1.5}
            strokeDasharray="6 4"
            dot={false}
            isAnimationActive={false}
            activeDot={false}
          >
            <LabelList
              dataKey="avg12"
              content={(p: { index?: number; x?: number | string; y?: number | string }) =>
                p.index === shown.length - 1 ? (
                  <text x={Number(p.x)} y={Number(p.y) - 10} textAnchor="end" className="fill-muted-foreground text-xs">
                    avg {signedEuro(lastAvg)}
                  </text>
                ) : null
              }
            />
          </Line>
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}

/* --------------------------------------------------------- liquid wealth */

export function LiquidChart({ data }: { data: { month: Month; savings: number; investments: number }[] }) {
  return (
    <div className="h-64">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis dataKey="month" ticks={januaries(data, 2)} tickFormatter={yearTick} tick={axisTick} tickLine={false} axisLine={false} dy={6} />
          <YAxis tickFormatter={euroAxis} tick={axisTick} tickLine={false} axisLine={false} width={64} />
          <Tooltip
            cursor={{ stroke: 'var(--muted-foreground)', strokeWidth: 1 }}
            content={tipFor<(typeof data)[number]>((d) => (
              <Tip
                title={monthLong(d.month)}
                rows={[
                  { label: 'Investments', value: euro(d.investments), color: TYPE_COLOR.investments },
                  { label: 'Savings', value: euro(d.savings), color: TYPE_COLOR.savings },
                  { label: 'Liquid total', value: euro(d.savings + d.investments) },
                ]}
              />
            ))}
          />
          <Area
            type="monotone"
            dataKey="savings"
            stackId="liquid"
            stroke={TYPE_COLOR.savings}
            strokeWidth={2}
            fill={TYPE_COLOR.savings}
            fillOpacity={0.14}
            isAnimationActive={false}
          />
          <Area
            type="monotone"
            dataKey="investments"
            stackId="liquid"
            stroke={TYPE_COLOR.investments}
            strokeWidth={2}
            fill={TYPE_COLOR.investments}
            fillOpacity={0.14}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}

/* -------------------------------------------------------------- year end */

export function YearEndChart({ data }: { data: { year: string; month: Month; value: number; partial: boolean }[] }) {
  const { domain, ticks } = niceScale(Math.min(0, ...data.map((d) => d.value)), Math.max(...data.map((d) => d.value)), 5)
  return (
    <div className="h-64">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 24, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis dataKey="year" tick={axisTick} tickLine={false} axisLine={false} dy={6} />
          <YAxis domain={domain} ticks={ticks} tickFormatter={euroAxis} tick={axisTick} tickLine={false} axisLine={false} width={64} />
          <Tooltip
            cursor={{ fill: 'var(--chart-wash)' }}
            content={tipFor<(typeof data)[number]>((d) => (
              <Tip title={d.partial ? `${d.year}, up to ${monthLong(d.month)}` : `End of ${d.year}`} rows={[{ label: 'Net worth', value: euro(d.value) }]} />
            ))}
          />
          <Bar dataKey="value" maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false}>
            {data.map((d) => (
              <Cell key={d.year} fill="var(--primary)" fillOpacity={d.partial ? 0.4 : 1} />
            ))}
            <LabelList
              dataKey="value"
              content={(p: { x?: number | string; y?: number | string; width?: number | string; value?: unknown }) => (
                <text x={Number(p.x) + Number(p.width) / 2} y={Number(p.y) - 8} textAnchor="middle" className="fill-muted-foreground text-xs">
                  {euroAxis(Number(p.value))}
                </text>
              )}
            />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

/* ----------------------------------------------------- expected return */

export function ExpectedReturnChart({ data }: { data: { month: Month; expected: number; weighted: number }[] }) {
  return (
    <div className="h-56">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis dataKey="month" ticks={januaries(data, 2)} tickFormatter={yearTick} tick={axisTick} tickLine={false} axisLine={false} dy={6} />
          <YAxis tickFormatter={euroAxis} tick={axisTick} tickLine={false} axisLine={false} width={64} />
          <ReferenceLine y={0} stroke="var(--muted-foreground)" strokeOpacity={0.5} />
          <Tooltip
            cursor={{ stroke: 'var(--muted-foreground)', strokeWidth: 1 }}
            content={tipFor<(typeof data)[number]>((d) => (
              <Tip
                title={monthLong(d.month)}
                rows={[
                  { label: 'Expected per year', value: signedEuro(d.expected) },
                  { label: 'Weighted return', value: percent(d.weighted) },
                ]}
              />
            ))}
          />
          <Area type="stepAfter" dataKey="expected" stroke="var(--primary)" strokeWidth={2} fill="var(--chart-wash)" isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}

/* ---------------------------------------------------------- composition */

/** Parts of a whole as one segmented bar: 2px surface gaps, no strokes. */
export function CompositionBar({ assets, total }: { assets: { type: AssetType; value: number }[]; total: number }) {
  return (
    <div>
      <div className="flex h-6 gap-0.5 overflow-hidden rounded-[4px]" aria-hidden="true">
        {assets.map((a) => (
          <div key={a.type} style={{ flexGrow: a.value, background: TYPE_COLOR[a.type] }} title={`${TYPE_LABEL[a.type]}: ${euro(a.value)}`} />
        ))}
      </div>
      <dl className="mt-4 divide-y text-sm">
        {assets.map((a) => (
          <div key={a.type} className="grid grid-cols-[1fr_auto_4rem] items-center gap-3 py-2">
            <dt className="flex items-center gap-2">
              <span className="size-2.5 rounded-full" style={{ background: TYPE_COLOR[a.type] }} aria-hidden="true" />
              {TYPE_LABEL[a.type]}
            </dt>
            <dd className="text-right tabular-nums">{euro(a.value)}</dd>
            <dd className={cn('text-right text-muted-foreground tabular-nums')}>{percent(a.value / total)}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
