import { useId, useState } from 'react'
import { ChartColumn, Table2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export interface TableView {
  columns: { label: string; align?: 'left' | 'right' }[]
  rows: (string | number)[][]
}

/**
 * A titled chart section. Every chart carries a table view of the same
 * numbers, so nothing depends on telling colours apart.
 */
export function ChartFrame({
  title,
  description,
  legend,
  table,
  className,
  children,
}: {
  title: string
  description?: React.ReactNode
  legend?: { label: string; color: string; dashed?: boolean }[]
  table: TableView
  className?: string
  children: React.ReactNode
}) {
  const [asTable, setAsTable] = useState(false)
  const id = useId()
  return (
    <section aria-labelledby={id} className={cn('min-w-0', className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id={id} className="text-lg font-semibold tracking-tight">
            {title}
          </h2>
          {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={() => setAsTable((v) => !v)}
          aria-pressed={asTable}
          aria-label={asTable ? `Show ${title} as a chart` : `Show ${title} as a table`}
          title={asTable ? 'Show chart' : 'Show table'}
          className="shrink-0 text-muted-foreground"
        >
          {asTable ? <ChartColumn /> : <Table2 />}
        </Button>
      </div>

      {legend && !asTable && (
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
          {legend.map((l) => (
            <li key={l.label} className="flex items-center gap-1.5">
              {l.dashed ? (
                <svg width="16" height="4" aria-hidden="true">
                  <line x1="0" y1="2" x2="16" y2="2" stroke={l.color} strokeWidth="1.5" strokeDasharray="4 3" />
                </svg>
              ) : (
                <span className="size-2.5 rounded-full" style={{ background: l.color }} aria-hidden="true" />
              )}
              {l.label}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-4">{asTable ? <DataTable table={table} /> : children}</div>
    </section>
  )
}

export function DataTable({ table }: { table: TableView }) {
  return (
    <div className="max-h-80 overflow-auto rounded-md border">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-muted">
          <tr>
            {table.columns.map((c) => (
              <th key={c.label} scope="col" className={cn('px-3 py-2 font-medium text-muted-foreground', c.align === 'right' ? 'text-right' : 'text-left')}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((r, i) => (
            <tr key={i} className="border-t">
              {r.map((cell, j) => (
                <td key={j} className={cn('px-3 py-1.5 tabular-nums', table.columns[j]?.align === 'right' && 'text-right')}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
