import type { Month } from '@networth/core'

// UI copy is English; money and percentages use Dutch notation (€ 1.234, 4,8%).
const euro0 = new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 })
const euro2 = new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR' })
const plain0 = new Intl.NumberFormat('nl-NL', { maximumFractionDigits: 0 })
const pct = new Intl.NumberFormat('nl-NL', { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 2 })

export const euro = (cents: number) => {
  const v = Math.round(cents / 100)
  return v < 0 ? `\u2212${euro0.format(-v)}` : euro0.format(v)
}
export const euroCents = (cents: number) => (cents < 0 ? `\u2212${euro2.format(-cents / 100)}` : euro2.format(cents / 100))
export const amount = (cents: number) => plain0.format(Math.round(cents / 100))

/** Signed amount with a real minus sign: +€ 1.240 / −€ 830 */
export function signedEuro(cents: number) {
  const s = euro0.format(Math.abs(Math.round(cents / 100)))
  return cents > 0 ? `+${s}` : cents < 0 ? `−${s}` : s
}

/** Axis ticks: € 0, € 50k, € 1,2 mln */
export function euroAxis(cents: number) {
  const v = cents / 100
  const a = Math.abs(v)
  const sign = v < 0 ? '−' : ''
  if (a >= 1_000_000) return `${sign}€ ${(a / 1_000_000).toLocaleString('nl-NL', { maximumFractionDigits: 1 })} mln`
  if (a >= 1000) return `${sign}€ ${(a / 1000).toLocaleString('nl-NL', { maximumFractionDigits: a < 10_000 ? 1 : 0 })}k`
  return `${sign}€ ${Math.round(a)}`
}

export const percent = (fraction: number) => (fraction < 0 ? `\u2212${pct.format(-fraction)}` : pct.format(fraction))

export function signedPercent(fraction: number) {
  const s = pct.format(Math.abs(fraction))
  return fraction > 0 ? `+${s}` : fraction < 0 ? `−${s}` : s
}

const monthShort = new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' })
const monthLongFmt = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const monthOnly = new Intl.DateTimeFormat('en-GB', { month: 'long', timeZone: 'UTC' })
const dayFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })

const toDate = (m: string) => new Date(`${m}T00:00:00Z`)
export const monthLabel = (m: Month) => monthShort.format(toDate(m))
export const monthLong = (m: Month) => monthLongFmt.format(toDate(m))
export const monthName = (m: Month) => monthOnly.format(toDate(m))
const dayLocal = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
/** A calendar date (2026-12-20) or a timestamp from the API, shown in local time. */
export const dayLabel = (d: string) => (d.length === 10 ? dayFmt.format(toDate(d)) : dayLocal.format(new Date(d)))
export const yearOf = (m: Month) => Number(m.slice(0, 4))

/** Whole months from `from` to `to` (0 when equal). */
export function monthsSince(from: Month, to: Month) {
  return (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(to.slice(5, 7)) - Number(from.slice(5, 7))
}

/** Round axis bounds and a step that lands on 1, 2, 2.5 or 5 × 10^n. */
export function niceScale(min: number, max: number, count = 5) {
  const raw = (max - min) / Math.max(count - 1, 1)
  const mag = 10 ** Math.floor(Math.log10(raw || 1))
  const step = ([1, 2, 2.5, 5, 10].find((m) => m * mag >= raw) ?? 10) * mag
  const lo = Math.floor(min / step) * step
  const hi = Math.ceil(max / step) * step
  const ticks: number[] = []
  for (let t = lo; t <= hi + step / 2; t += step) ticks.push(t)
  return { domain: [lo, hi] as [number, number], ticks }
}
