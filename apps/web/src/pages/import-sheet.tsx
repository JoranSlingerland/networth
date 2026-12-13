import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { sheetTabOf, type Month, type SheetTab } from '@networth/core'
import { Check, FileSpreadsheet, Upload } from 'lucide-react'
import { Link } from 'react-router'
import { PageHeader } from '@/components/app-shell'
import { Button } from '@/components/ui/button'
import { api, ApiError, type ImportRejection, type ImportSummary } from '@/lib/api'
import { euroCents, monthLabel } from '@/lib/format'
import { TYPE_LABEL } from '@/lib/series'
import { useSession } from '@/lib/session'
import { cn } from '@/lib/utils'

const TABS: { tab: SheetTab; name: string; why: string; needed: boolean }[] = [
  { tab: 'data', name: 'Data', why: 'Every balance, with its account, type and return', needed: true },
  { tab: 'totals', name: 'Totals', why: 'Net worth per month, to check the import against', needed: true },
  { tab: 'buckets', name: 'Buckets', why: 'Reserved cash', needed: false },
  { tab: 'oneOffs', name: 'One-offs', why: 'Months marked as unusual', needed: false },
]

type Chosen = Partial<Record<SheetTab, File>>

const month = (m: string) => monthLabel(m as Month)

function Problems({ error }: { error: Error }) {
  const body = (error instanceof ApiError ? error.body : {}) as ImportRejection
  return (
    <div role="alert" className="mt-6 border-t border-loss/40 pt-6">
      <p className="font-medium text-loss">{error instanceof ApiError ? error.message : 'Could not reach the server. Try again.'}</p>
      {body.problems && (
        <>
          <p className="mt-2 text-sm text-muted-foreground">Fix these in the sheet, download the tabs again and check once more.</p>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">
            {body.problems.slice(0, 50).map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
          {body.problems.length > 50 && <p className="mt-2 text-sm text-muted-foreground">And {body.problems.length - 50} more.</p>}
        </>
      )}
      {body.mismatches && (
        <>
          <p className="mt-2 text-sm text-muted-foreground">
            The balances of these months don't add up to the net worth in the Totals tab. Often a row is missing in the Data tab, or one has the wrong month.
          </p>
          <table className="mt-3 w-full max-w-xl text-sm">
            <thead className="text-muted-foreground">
              <tr className="border-b">
                <th scope="col" className="py-2 text-left font-medium">
                  Month
                </th>
                <th scope="col" className="py-2 text-right font-medium">
                  Totals tab
                </th>
                <th scope="col" className="py-2 text-right font-medium">
                  Sum of balances
                </th>
                <th scope="col" className="py-2 text-right font-medium">
                  Difference
                </th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {body.mismatches.map((m) => (
                <tr key={m.month} className="border-b">
                  <td className="py-2">{month(m.month)}</td>
                  <td className="py-2 text-right">{m.sheetCents === null ? 'No total' : euroCents(m.sheetCents)}</td>
                  <td className="py-2 text-right">{euroCents(m.importCents)}</td>
                  <td className="py-2 text-right">
                    {m.sheetCents === null ? '' : `${m.importCents > m.sheetCents ? '+' : ''}${euroCents(m.importCents - m.sheetCents)}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  )
}

function Preview({ summary }: { summary: ImportSummary }) {
  return (
    <>
      <table className="mt-4 w-full text-sm">
        <thead className="text-muted-foreground">
          <tr className="border-b">
            <th scope="col" className="py-2 text-left font-medium">
              Account
            </th>
            <th scope="col" className="hidden py-2 text-left font-medium sm:table-cell">
              Type
            </th>
            <th scope="col" className="hidden py-2 text-left font-medium sm:table-cell">
              Liquid
            </th>
            <th scope="col" className="py-2 text-right font-medium">
              Months
            </th>
            <th scope="col" className="hidden py-2 text-right font-medium sm:table-cell">
              Rates
            </th>
          </tr>
        </thead>
        <tbody>
          {summary.accounts.map((a) => (
            <tr key={a.name} className="border-b">
              <td className="py-2">
                <span className="font-medium">{a.name}</span>
                {a.kind === 'liability' && <span className="text-muted-foreground">, liability</span>}
                {a.closedMonth && <span className="block text-muted-foreground">Closed after {month(a.closedMonth)}</span>}
              </td>
              <td className="hidden py-2 sm:table-cell">{TYPE_LABEL[a.type]}</td>
              <td className="hidden py-2 sm:table-cell">{a.liquid ? 'Yes' : 'No'}</td>
              <td className="py-2 text-right tabular-nums">{a.balances}</td>
              <td className="hidden py-2 text-right tabular-nums sm:table-cell">{a.rates}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="mt-6 grid gap-4 text-sm sm:grid-cols-2">
        <div>
          <dt className="font-medium">Buckets</dt>
          <dd className="text-muted-foreground">
            {summary.buckets.length ? summary.buckets.map((b) => `${b.name} (${euroCents(b.amountCents)})`).join(', ') : 'None'}
          </dd>
        </div>
        <div>
          <dt className="font-medium">One-off months</dt>
          <dd className="text-muted-foreground">{summary.oneOffs.length ? summary.oneOffs.map((o) => `${month(o.month)}: ${o.note}`).join('; ') : 'None'}</dd>
        </div>
      </dl>
    </>
  )
}

export function ImportSheet() {
  const { role } = useSession()
  const queryClient = useQueryClient()
  const [chosen, setChosen] = useState<Chosen>({})
  const [ignored, setIgnored] = useState<string[]>([])
  const [dragging, setDragging] = useState(false)

  const send = (dryRun: boolean) => async () => {
    const files = Object.fromEntries(await Promise.all(Object.entries(chosen).map(async ([tab, file]) => [tab, await file.text()])))
    return api<ImportSummary>('/import/sheet', { body: { files, dryRun } })
  }
  const check = useMutation({ mutationFn: send(true) })
  const save = useMutation({
    mutationFn: send(false),
    onSuccess: () => queryClient.invalidateQueries(),
  })

  function choose(list: FileList | null) {
    if (!list) return
    const next = { ...chosen }
    const skipped: string[] = []
    for (const file of Array.from(list)) {
      const tab = sheetTabOf(file.name)
      if (tab) next[tab] = file
      else skipped.push(file.name)
    }
    setChosen(next)
    setIgnored(skipped)
    check.reset()
    save.reset()
  }

  if (role !== 'owner') {
    return (
      <>
        <PageHeader title="Import the sheet" />
        <p className="text-muted-foreground">Only the household owner can import the sheet, because it fills in the whole household.</p>
      </>
    )
  }

  const ready = Boolean(chosen.data && chosen.totals)
  const preview = check.data
  const done = save.data

  if (done) {
    return (
      <>
        <PageHeader title="Sheet imported" />
        <div className="max-w-2xl space-y-4">
          <p className="flex items-center gap-2 text-lg">
            <Check className="size-5 text-gain" aria-hidden="true" />
            {done.months} months, {month(done.from)} to {month(done.to)}, with {done.accounts.length} accounts.
          </p>
          <p className="text-muted-foreground">
            Every account came in shared. Each person can make their own accounts personal on the Accounts page. Buckets came in as fixed amounts: give a fund
            that grows each month its monthly amount there too.
          </p>
          <p className="text-muted-foreground">You can delete the CSV files now. They hold your balances.</p>
          <Button asChild>
            <Link to="/accounts">Go to accounts</Link>
          </Button>
        </div>
      </>
    )
  }

  return (
    <>
      <PageHeader
        title="Import the sheet"
        description="Bring in the Vermogen tracker V3 history once. Nothing is saved until every month adds up to the Totals tab."
      />
      <div className="max-w-4xl">
        <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
          <li>In Google Sheets, open each tab below and choose File → Download → Comma-separated values (.csv).</li>
          <li>Keep the names Sheets gives the files, such as “Vermogen tracker V3 - Data.csv”.</li>
          <li>Choose or drop them here. They are read in this browser and sent only to your own server.</li>
        </ol>

        {/* Dropping is a shortcut; the file input inside is the keyboard and screen reader way in. */}
        {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
        <label
          className={cn(
            'mt-6 flex cursor-pointer flex-col items-center gap-2 rounded-md border border-dashed p-8 text-center transition-colors focus-within:ring-2 focus-within:ring-ring hover:bg-secondary/50',
            dragging && 'bg-secondary',
          )}
          onDragOver={(e) => {
            e.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDragging(false)
            choose(e.dataTransfer.files)
          }}
        >
          <Upload className="size-6 text-muted-foreground" aria-hidden="true" />
          <span className="font-medium">Choose the CSV files</span>
          <span className="text-sm text-muted-foreground">or drop them here</span>
          <input type="file" accept=".csv,text/csv" multiple className="sr-only" onChange={(e) => choose(e.target.files)} />
        </label>

        <ul className="mt-6 divide-y border-y text-sm">
          {TABS.map((t) => {
            const file = chosen[t.tab]
            return (
              <li key={t.tab} className="flex items-center gap-3 py-3">
                {file ? (
                  <Check className="size-4 text-gain" aria-label="Chosen" />
                ) : (
                  <FileSpreadsheet className="size-4 text-muted-foreground" aria-hidden="true" />
                )}
                <span className="flex-1">
                  <span className="font-medium">{t.name}</span>
                  <span className="text-muted-foreground">{t.needed ? '' : ', optional'}</span>
                  <span className="block text-muted-foreground">{file ? file.name : t.why}</span>
                </span>
              </li>
            )
          })}
        </ul>
        {ignored.length > 0 && <p className="mt-3 text-sm text-muted-foreground">Not a tab of the sheet, so not used: {ignored.join(', ')}.</p>}

        <Button className="mt-6" variant={preview ? 'outline' : 'default'} disabled={!ready || check.isPending} onClick={() => check.mutate()}>
          {check.isPending ? 'Checking…' : preview ? 'Check again' : 'Check the files'}
        </Button>
        {!ready && <p className="mt-2 text-sm text-muted-foreground">Data and Totals are needed.</p>}

        {check.error && <Problems error={check.error} />}

        {preview && (
          <section aria-labelledby="preview" className="mt-8 border-t pt-8">
            <h2 id="preview" className="font-semibold">
              Ready to import
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {preview.months} months, {month(preview.from)} to {month(preview.to)}: {preview.balances} balances in {preview.accounts.length} accounts. Net
              worth matches the Totals tab in every month.
            </p>
            <Preview summary={preview} />
            <p className="mt-6 text-sm text-muted-foreground">Every account comes in shared. Each person can make their own personal afterwards.</p>
            <Button className="mt-4" disabled={save.isPending} onClick={() => save.mutate()}>
              {save.isPending ? 'Importing…' : `Import ${preview.months} months`}
            </Button>
            {save.error && <Problems error={save.error} />}
          </section>
        )}
      </div>
    </>
  )
}
