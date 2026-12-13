import type { ReactNode } from 'react'
import type { TooltipContentProps, TooltipContentType } from 'recharts'

/** Typed custom tooltip content: render gets the hovered data row. */
export function tipFor<T>(render: (d: T) => ReactNode): TooltipContentType {
  return ({ active, payload }: TooltipContentProps) => {
    const d = payload?.[0]?.payload as T | undefined
    return active && d ? render(d) : null
  }
}
