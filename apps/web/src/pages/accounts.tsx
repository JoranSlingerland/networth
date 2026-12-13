import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Plus, X } from 'lucide-react'
import { parseEuro, type Month } from '@networth/core'
import { PageHeader } from '@/components/app-shell'
import { LedgerError, LedgerLoading } from '@/components/ledger-state'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { api, ApiError, type Account, type AccountType, type Bucket } from '@/lib/api'
import { euro, monthLabel, monthsSince, percent } from '@/lib/format'
import { currentMonth, ledgerKeys, useLedger, type Ledger } from '@/lib/ledger'
import { ownerName, rateAt, TYPE_LABEL, visibleAccounts } from '@/lib/series'
import { useSession } from '@/lib/session'
import { cn, field } from '@/lib/utils'

const message = (error: unknown) => (error instanceof ApiError ? error.message : 'Could not reach the server. Try again.')
const asMonth = (input: string) => (input ? (`${input}-01` as Month) : null)
const thisMonth = currentMonth

function Problem({ error }: { error: unknown }) {
  return error ? (
    <p role="alert" className="text-sm text-loss">
      {message(error)}
    </p>
  ) : null
}

/** Refreshes everything the pages derive from accounts and balances. */
function useRefresh() {
  const queryClient = useQueryClient()
  return () => Promise.all([...ledgerKeys, ['buckets']].map((queryKey) => queryClient.invalidateQueries({ queryKey })))
}

export function Accounts() {
  const { ledger, error } = useLedger()
  const { role } = useSession()
  if (error) return <LedgerError />
  if (!ledger) return <LedgerLoading />
  const canEdit = role !== 'viewer'
  return (
    <>
      <PageHeader title="Accounts" description="Everything you track, what you expect each to earn, and money you have set aside." />
      <Tabs defaultValue="accounts">
        <TabsList className="mb-8 max-w-full [scrollbar-width:none] justify-start overflow-x-auto">
          <TabsTrigger value="accounts">Accounts</TabsTrigger>
          <TabsTrigger value="returns">Expected returns</TabsTrigger>
          <TabsTrigger value="buckets">Buckets</TabsTrigger>
          <TabsTrigger value="oneoffs">One-off months</TabsTrigger>
        </TabsList>
        <TabsContent value="accounts">
          <AccountList L={ledger} canEdit={canEdit} />
        </TabsContent>
        <TabsContent value="returns">
          <Returns L={ledger} canEdit={canEdit} />
        </TabsContent>
        <TabsContent value="buckets">
          <Buckets L={ledger} canEdit={canEdit} />
        </TabsContent>
        <TabsContent value="oneoffs">
          <OneOffs L={ledger} canEdit={canEdit} />
        </TabsContent>
      </Tabs>
    </>
  )
}

function SectionHead({ title, description, action }: { title: string; description: string; action?: React.ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div className="max-w-xl">
        <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
        <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>
      </div>
      {action}
    </div>
  )
}

/* ---------------------------------------------------------------- list */

function AccountList({ L, canEdit }: { L: Ledger; canEdit: boolean }) {
  const [editing, setEditing] = useState<Account | 'new' | null>(null)
  const all = visibleAccounts(L, 'all')
  const active = all.filter((a) => a.active)
  const closed = all.filter((a) => !a.active)
  return (
    <>
      <SectionHead
        title={`${active.length} open ${active.length === 1 ? 'account' : 'accounts'}`}
        description="Shared accounts are visible to everyone in the household; your own accounts only to you."
        action={
          canEdit && (
            <Button onClick={() => setEditing('new')}>
              <Plus /> Add account
            </Button>
          )
        }
      />
      {active.length ? (
        <AccountTable L={L} accounts={active} onEdit={canEdit ? setEditing : undefined} />
      ) : (
        <p className="text-sm text-muted-foreground">No open accounts yet.</p>
      )}
      {closed.length > 0 && (
        <details className="mt-8">
          <summary className="cursor-pointer text-sm font-medium text-muted-foreground hover:text-foreground">
            {closed.length} closed {closed.length === 1 ? 'account' : 'accounts'}, kept for their history
          </summary>
          <div className="mt-3">
            <AccountTable L={L} accounts={closed} onEdit={canEdit ? setEditing : undefined} />
          </div>
        </details>
      )}
      {editing && <AccountDialog L={L} account={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </>
  )
}

function AccountTable({ L, accounts, onEdit }: { L: Ledger; accounts: Account[]; onEdit?: (a: Account) => void }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-muted-foreground">
          <tr className="border-b">
            <th scope="col" className="py-2 text-left font-medium">
              Account
            </th>
            <th scope="col" className="hidden py-2 text-left font-medium sm:table-cell">
              Type
            </th>
            <th scope="col" className="py-2 text-left font-medium">
              Owner
            </th>
            <th scope="col" className="hidden py-2 text-left font-medium sm:table-cell">
              Liquid
            </th>
            <th scope="col" className="py-2 text-right font-medium">
              {L.latest ? monthLabel(L.latest) : 'Balance'}
            </th>
            {onEdit && (
              <th scope="col" className="w-10">
                <span className="sr-only">Edit</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {accounts.map((a) => {
            const value = a.closedMonth ? L.balance(a.id, a.closedMonth as Month) : L.latest ? L.balance(a.id, L.latest) : undefined
            return (
              <tr key={a.id} className="border-b last:border-0">
                <td className="py-3">
                  <span className="font-medium">{a.name}</span>
                  <span className="block text-muted-foreground">
                    {[a.institution, a.closedMonth ? `closed after ${monthLabel(a.closedMonth as Month)}` : null].filter(Boolean).join(', ')}
                    <span className="sm:hidden">
                      {a.institution || a.closedMonth ? ', ' : ''}
                      {TYPE_LABEL[a.type].toLowerCase()}
                    </span>
                  </span>
                </td>
                <td className="hidden py-3 sm:table-cell">{TYPE_LABEL[a.type]}</td>
                <td className="py-3">{ownerName(L, a)}</td>
                <td className="hidden py-3 sm:table-cell">{a.liquid ? 'Yes' : 'No'}</td>
                <td className={cn('py-3 text-right tabular-nums', !a.active && 'text-muted-foreground')}>{value === undefined ? '–' : euro(value)}</td>
                {onEdit && (
                  <td className="py-3 text-right">
                    <Button variant="ghost" size="icon" className="size-8" onClick={() => onEdit(a)} aria-label={`Edit ${a.name}`}>
                      <Pencil className="size-4" />
                    </Button>
                  </td>
                )}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function AccountDialog({ L, account, onClose }: { L: Ledger; account?: Account; onClose: () => void }) {
  const refresh = useRefresh()
  const [type, setType] = useState<AccountType>(account?.type ?? 'savings')
  const [liquid, setLiquid] = useState(account?.liquid ?? true)
  const [shared, setShared] = useState(account ? account.ownerUserId === null : true)
  const [closing, setClosing] = useState(Boolean(account?.closedMonth))
  const done = async () => {
    await refresh()
    onClose()
  }
  const saveAccount = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      account ? api(`/accounts/${account.id}`, { method: 'PATCH', body }) : api('/accounts', { method: 'POST', body }),
    onSuccess: done,
  })
  const remove = useMutation({ mutationFn: () => api(`/accounts/${account!.id}`, { method: 'DELETE' }), onSuccess: done })
  const lastMonth = account ? (L.months.filter((m) => L.balance(account.id, m) !== undefined).at(-1) ?? null) : null

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{account ? `Edit ${account.name}` : 'Add account'}</DialogTitle>
          <DialogDescription>
            {account ? 'Changes apply to all months; balances stay as they are.' : 'It shows up in the monthly entry from this month on.'}
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            const form = new FormData(e.currentTarget)
            const closedMonth = closing ? asMonth(field(form, 'closed')) : null
            saveAccount.mutate({
              name: field(form, 'name'),
              institution: field(form, 'institution') || null,
              type,
              kind: type === 'mortgage' ? 'liability' : 'asset',
              liquid,
              ownerUserId: shared ? null : L.meId,
              ...(account ? { closedMonth } : {}),
            })
          }}
        >
          <div className="grid gap-2">
            <Label htmlFor="acc-name">Name</Label>
            <Input id="acc-name" name="name" required maxLength={100} defaultValue={account?.name} placeholder="Holiday savings" />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="acc-inst">Bank or provider</Label>
            <Input id="acc-inst" name="institution" maxLength={100} defaultValue={account?.institution ?? ''} placeholder="Spaarbank" />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="acc-type">Type</Label>
            <Select value={type} onValueChange={(v) => setType(v as AccountType)}>
              <SelectTrigger id="acc-type" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(TYPE_LABEL).map(([v, l]) => (
                  <SelectItem key={v} value={v}>
                    {l}
                    {v === 'mortgage' ? ' (a debt)' : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center justify-between gap-4">
            <Label htmlFor="acc-liquid" className="flex-col items-start gap-0.5">
              Liquid
              <span className="font-normal text-muted-foreground">You can reach the money within days</span>
            </Label>
            <Switch id="acc-liquid" checked={liquid} onCheckedChange={setLiquid} />
          </div>
          <div className="flex items-center justify-between gap-4">
            <Label htmlFor="acc-shared" className="flex-col items-start gap-0.5">
              Shared with the household
              <span className="font-normal text-muted-foreground">{shared ? 'Everyone in the household sees it' : 'Only you see it'}</span>
            </Label>
            <Switch id="acc-shared" checked={shared} onCheckedChange={setShared} />
          </div>
          {account && (
            <div className="grid gap-2 border-t pt-4">
              <div className="flex items-center justify-between gap-4">
                <Label htmlFor="acc-closed" className="flex-col items-start gap-0.5">
                  Closed
                  <span className="font-normal text-muted-foreground">Kept for its history, left out of new months</span>
                </Label>
                <Switch id="acc-closed" checked={closing} onCheckedChange={setClosing} />
              </div>
              {closing && (
                <div className="grid gap-2">
                  <Label htmlFor="acc-closed-month">Last month with a balance</Label>
                  <Input
                    id="acc-closed-month"
                    name="closed"
                    type="month"
                    required
                    defaultValue={(account.closedMonth ?? lastMonth ?? thisMonth()).slice(0, 7)}
                    max={thisMonth().slice(0, 7)}
                  />
                </div>
              )}
            </div>
          )}
          <Problem error={saveAccount.error ?? remove.error} />
          <DialogFooter className="gap-2 sm:justify-between">
            {account && account.firstMonth === null ? (
              <Button type="button" variant="ghost" className="text-loss" disabled={remove.isPending} onClick={() => remove.mutate()}>
                Delete account
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <DialogClose asChild>
                <Button type="button" variant="outline">
                  Cancel
                </Button>
              </DialogClose>
              <Button type="submit" disabled={saveAccount.isPending}>
                {account ? 'Save changes' : 'Add account'}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/* ------------------------------------------------------------- returns */

function Returns({ L, canEdit }: { L: Ledger; canEdit: boolean }) {
  const [editing, setEditing] = useState<Account | null>(null)
  const accounts = visibleAccounts(L, 'all', { includeClosed: false })
  const now = L.latest ?? thisMonth()
  return (
    <>
      <SectionHead
        title="Expected returns"
        description="The yearly rate you expect per account. A new rate starts from the month you choose, so earlier months keep the rate you had then."
      />
      {accounts.length === 0 && <p className="text-sm text-muted-foreground">No open accounts yet.</p>}
      <ul className="divide-y border-y empty:hidden">
        {accounts.map((a) => {
          const history = a.rates.toReversed()
          const current = history.find((r) => r.validFrom <= now) ?? history.at(-1)
          return (
            <li key={a.id} className="grid gap-3 py-4 sm:grid-cols-[1fr_auto_auto] sm:items-center sm:gap-8">
              <div>
                <p className="font-medium">{a.name}</p>
                <p className="text-sm text-muted-foreground">{a.kind === 'liability' ? 'Interest you pay' : a.institution}</p>
              </div>
              <ol className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground sm:justify-end" aria-label={`Rate history for ${a.name}`}>
                {history
                  .filter((r) => r !== current)
                  .slice(0, 3)
                  .map((r) => (
                    <li key={r.validFrom} className="tabular-nums">
                      <span className={cn(r.validFrom < (current?.validFrom ?? '') && 'line-through decoration-muted-foreground/40')}>
                        {percent(r.annualRate)}
                      </span>{' '}
                      from {monthLabel(r.validFrom as Month)}
                    </li>
                  ))}
              </ol>
              <div className="flex items-center gap-4 sm:justify-end">
                <div className="text-right">
                  <p className="text-xl figure font-semibold tabular-nums">{current ? percent(rateAt(a, now)) : '–'}</p>
                  <p className="text-xs text-muted-foreground">{current ? `since ${monthLabel(current.validFrom as Month)}` : 'No rate set'}</p>
                </div>
                {canEdit && (
                  <Button variant="outline" size="sm" onClick={() => setEditing(a)}>
                    {current ? 'Change' : 'Set'}
                  </Button>
                )}
              </div>
            </li>
          )
        })}
      </ul>
      {editing && <RateDialog L={L} account={editing} onClose={() => setEditing(null)} />}
    </>
  )
}

function RateDialog({ L, account, onClose }: { L: Ledger; account: Account; onClose: () => void }) {
  const refresh = useRefresh()
  const [problem, setProblem] = useState<string>()
  const save = useMutation({
    mutationFn: ({ validFrom, annualRate }: { validFrom: Month; annualRate: number }) =>
      api(`/accounts/${account.id}/rates/${validFrom}`, { method: 'PUT', body: { annualRate } }),
    onSuccess: async () => {
      await refresh()
      onClose()
    },
  })
  const current = rateAt(account, L.latest ?? thisMonth())
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New rate for {account.name}</DialogTitle>
          <DialogDescription>Months before the start month keep their old rate. Setting a rate for a month that has one replaces it.</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault()
            const form = new FormData(e.currentTarget)
            const rate = Number(field(form, 'rate').replace(/\s|%/g, '').replace(',', '.'))
            const validFrom = asMonth(field(form, 'from'))
            if (!Number.isFinite(rate) || !validFrom) return setProblem('Use a rate like 2,25')
            setProblem(undefined)
            save.mutate({ validFrom, annualRate: Math.round(rate * 1e6) / 1e8 })
          }}
        >
          <div className="grid gap-2">
            <Label htmlFor="rate">Yearly rate</Label>
            <div className="relative">
              <Input
                id="rate"
                name="rate"
                inputMode="decimal"
                required
                defaultValue={(Math.round(current * 1e6) / 1e4).toLocaleString('nl-NL')}
                className="pr-7 text-right tabular-nums"
              />
              <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-muted-foreground">%</span>
            </div>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="from">Starts in</Label>
            <Input id="from" name="from" type="month" required defaultValue={L.entry.slice(0, 7)} />
          </div>
          <div className="sm:col-span-2">
            {problem ? (
              <p role="alert" className="text-sm text-loss">
                {problem}
              </p>
            ) : (
              <Problem error={save.error} />
            )}
          </div>
          <DialogFooter className="sm:col-span-2">
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" disabled={save.isPending}>
              Save rate
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/* ------------------------------------------------------------- buckets */

const bucketsQuery = { queryKey: ['buckets'], queryFn: () => api<{ buckets: Bucket[] }>('/buckets').then((r) => r.buckets) }

function bucketValue(b: Bucket, at: Month) {
  if (!b.monthlyAccrualCents || !b.startMonth || b.startMonth > at) return b.amountCents
  return b.amountCents + b.monthlyAccrualCents * (monthsSince(b.startMonth as Month, at) + 1)
}

function Buckets({ L, canEdit }: { L: Ledger; canEdit: boolean }) {
  const { data: buckets, error } = useQuery(bucketsQuery)
  const [editing, setEditing] = useState<Bucket | 'new' | null>(null)
  if (error) return <LedgerError />
  if (!buckets) return <LedgerLoading />
  const at = L.latest ?? thisMonth()
  const reserved = buckets.reduce((s, b) => s + bucketValue(b, at), 0)
  const savings = visibleAccounts(L, 'all')
    .filter((a) => a.type === 'savings')
    .reduce((s, a) => s + (L.balance(a.id, at) ?? 0), 0)
  return (
    <>
      <SectionHead
        title="Buckets"
        description="Savings you have set aside for something. They stay in your net worth, but not in what is free to spend."
        action={
          canEdit && (
            <Button onClick={() => setEditing('new')}>
              <Plus /> Add bucket
            </Button>
          )
        }
      />
      <dl className="mb-8 grid max-w-xl grid-cols-2 gap-6">
        <div>
          <dt className="text-sm text-muted-foreground">Set aside</dt>
          <dd className="mt-1 text-2xl figure font-semibold tabular-nums">{euro(reserved)}</dd>
        </div>
        <div>
          <dt className="text-sm text-muted-foreground">Savings free to spend</dt>
          <dd className="mt-1 text-2xl figure font-semibold tabular-nums">{euro(savings - reserved)}</dd>
        </div>
      </dl>
      {buckets.length === 0 ? (
        <p className="text-sm text-muted-foreground">No buckets yet.</p>
      ) : (
        <ul className="max-w-3xl divide-y border-y">
          {buckets.map((b) => (
            <li key={b.id} className="flex items-center justify-between gap-4 py-4">
              <div className="min-w-0 flex-1">
                <p className="font-medium">{b.name}</p>
                <p className="text-sm text-muted-foreground">
                  {b.monthlyAccrualCents && b.startMonth
                    ? `Grows ${euro(b.monthlyAccrualCents)} a month since ${monthLabel(b.startMonth as Month)}`
                    : 'Fixed amount'}
                </p>
              </div>
              <p className="text-lg font-semibold tabular-nums">{euro(bucketValue(b, at))}</p>
              {canEdit && (
                <Button variant="ghost" size="icon" className="size-8" onClick={() => setEditing(b)} aria-label={`Edit ${b.name}`}>
                  <Pencil className="size-4" />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {editing && <BucketDialog bucket={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </>
  )
}

function BucketDialog({ bucket, onClose }: { bucket?: Bucket; onClose: () => void }) {
  const refresh = useRefresh()
  const [grows, setGrows] = useState(Boolean(bucket?.monthlyAccrualCents))
  const [problem, setProblem] = useState<string>()
  const done = async () => {
    await refresh()
    onClose()
  }
  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) => (bucket ? api(`/buckets/${bucket.id}`, { method: 'PUT', body }) : api('/buckets', { body })),
    onSuccess: done,
  })
  const remove = useMutation({ mutationFn: () => api(`/buckets/${bucket!.id}`, { method: 'DELETE' }), onSuccess: done })
  const cents = (text: string) => {
    try {
      return text.trim() ? parseEuro(text) : 0
    } catch {
      return null
    }
  }
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{bucket ? `Edit ${bucket.name}` : 'Add bucket'}</DialogTitle>
          <DialogDescription>Money set aside for something, so it doesn't count as free to spend.</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            const form = new FormData(e.currentTarget)
            const amountCents = cents(field(form, 'amount'))
            const monthlyAccrualCents = grows ? cents(field(form, 'monthly')) : null
            if (amountCents === null || amountCents < 0 || (grows && !monthlyAccrualCents)) return setProblem('Use an amount like 1.234,56')
            setProblem(undefined)
            save.mutate({
              name: field(form, 'name'),
              amountCents,
              monthlyAccrualCents: grows ? monthlyAccrualCents : null,
              startMonth: grows ? asMonth(field(form, 'since')) : null,
            })
          }}
        >
          <div className="grid gap-2">
            <Label htmlFor="b-name">Name</Label>
            <Input id="b-name" name="name" required maxLength={100} defaultValue={bucket?.name} placeholder="Summer holiday" />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="b-amount">{grows ? 'Amount at the start' : 'Amount'}</Label>
            <Input
              id="b-amount"
              name="amount"
              inputMode="decimal"
              defaultValue={bucket ? (bucket.amountCents / 100).toLocaleString('nl-NL') : ''}
              placeholder="3.000"
              className="tabular-nums"
            />
          </div>
          <div className="flex items-center justify-between gap-4">
            <Label htmlFor="b-grows" className="flex-col items-start gap-0.5">
              Grows each month
              <span className="font-normal text-muted-foreground">For a fund you add a fixed amount to</span>
            </Label>
            <Switch id="b-grows" checked={grows} onCheckedChange={setGrows} />
          </div>
          {grows && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="b-monthly">Per month</Label>
                <Input
                  id="b-monthly"
                  name="monthly"
                  inputMode="decimal"
                  required
                  defaultValue={bucket?.monthlyAccrualCents ? (bucket.monthlyAccrualCents / 100).toLocaleString('nl-NL') : ''}
                  className="tabular-nums"
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="b-since">Since</Label>
                <Input id="b-since" name="since" type="month" required defaultValue={(bucket?.startMonth ?? thisMonth()).slice(0, 7)} />
              </div>
            </div>
          )}
          {problem ? (
            <p role="alert" className="text-sm text-loss">
              {problem}
            </p>
          ) : (
            <Problem error={save.error ?? remove.error} />
          )}
          <DialogFooter className="gap-2 sm:justify-between">
            {bucket ? (
              <Button type="button" variant="ghost" className="text-loss" disabled={remove.isPending} onClick={() => remove.mutate()}>
                Delete bucket
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <DialogClose asChild>
                <Button type="button" variant="outline">
                  Cancel
                </Button>
              </DialogClose>
              <Button type="submit" disabled={save.isPending}>
                {bucket ? 'Save changes' : 'Add bucket'}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/* ------------------------------------------------------------ one-offs */

function OneOffs({ L, canEdit }: { L: Ledger; canEdit: boolean }) {
  const refresh = useRefresh()
  const [adding, setAdding] = useState(false)
  const remove = useMutation({ mutationFn: (month: string) => api(`/one-off-months/${month}`, { method: 'DELETE' }), onSuccess: refresh })
  return (
    <>
      <SectionHead
        title="One-off months"
        description="Months with an unusual change, like a house purchase or a bonus. They are left out of the 12-month average, so it shows your usual pace."
        action={
          canEdit && (
            <Button onClick={() => setAdding(true)}>
              <Plus /> Mark a month
            </Button>
          )
        }
      />
      {L.oneOffs.length === 0 ? (
        <p className="text-sm text-muted-foreground">No months marked yet.</p>
      ) : (
        <ul className="max-w-3xl divide-y border-y">
          {L.oneOffs.toReversed().map((o) => (
            <li key={o.month} className="grid grid-cols-[7rem_1fr_auto] items-center gap-4 py-4">
              <p className="font-medium tabular-nums">{monthLabel(o.month as Month)}</p>
              <p className="text-muted-foreground">{o.note}</p>
              {canEdit ? (
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-8"
                  disabled={remove.isPending}
                  onClick={() => remove.mutate(o.month)}
                  aria-label={`Unmark ${monthLabel(o.month as Month)}`}
                >
                  <X className="size-4" />
                </Button>
              ) : (
                <span />
              )}
            </li>
          ))}
        </ul>
      )}
      <Problem error={remove.error} />
      {adding && <OneOffDialog L={L} onClose={() => setAdding(false)} />}
    </>
  )
}

function OneOffDialog({ L, onClose }: { L: Ledger; onClose: () => void }) {
  const refresh = useRefresh()
  const save = useMutation({
    mutationFn: ({ month, note }: { month: Month; note: string }) => api(`/one-off-months/${month}`, { method: 'PUT', body: { note } }),
    onSuccess: async () => {
      await refresh()
      onClose()
    },
  })
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Mark a one-off month</DialogTitle>
          <DialogDescription>Its change stays in your net worth, but out of the 12-month average.</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            const form = new FormData(e.currentTarget)
            const month = asMonth(field(form, 'month'))
            if (month) save.mutate({ month, note: field(form, 'note') })
          }}
        >
          <div className="grid gap-2">
            <Label htmlFor="o-month">Month</Label>
            <Input id="o-month" name="month" type="month" required defaultValue={(L.latest ?? thisMonth()).slice(0, 7)} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="o-note">What happened</Label>
            <Input id="o-note" name="note" required maxLength={500} placeholder="Year-end bonus" />
          </div>
          <Problem error={save.error} />
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" disabled={save.isPending}>
              Mark month
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
