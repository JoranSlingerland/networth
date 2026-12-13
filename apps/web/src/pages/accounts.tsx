import { useState } from 'react'
import { Plus } from 'lucide-react'
import type { Month } from '@networth/core'
import { PageHeader } from '@/components/app-shell'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { euro, monthLabel, monthsSince, percent } from '@/lib/format'
import { ownerName, rateAt, TYPE_LABEL, visibleAccounts } from '@/lib/series'
import { cn } from '@/lib/utils'
import { balance, buckets, ENTRY_MONTH, LATEST_MONTH, oneOffMonths, returnAssumptions, type Account } from '@/mock/household'

export function Accounts() {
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
          <AccountList />
        </TabsContent>
        <TabsContent value="returns">
          <Returns />
        </TabsContent>
        <TabsContent value="buckets">
          <Buckets />
        </TabsContent>
        <TabsContent value="oneoffs">
          <OneOffs />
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

function AccountList() {
  const all = visibleAccounts('all')
  const active = all.filter((a) => a.active)
  const closed = all.filter((a) => !a.active)
  return (
    <>
      <SectionHead
        title={`${active.length} open accounts`}
        description="Shared accounts are visible to everyone in the household; your own accounts only to you."
        action={<AccountDialog />}
      />
      <AccountTable accounts={active} />
      {closed.length > 0 && (
        <details className="mt-8">
          <summary className="cursor-pointer text-sm font-medium text-muted-foreground hover:text-foreground">
            {closed.length} closed {closed.length === 1 ? 'account' : 'accounts'}, kept for their history
          </summary>
          <div className="mt-3">
            <AccountTable accounts={closed} />
          </div>
        </details>
      )}
    </>
  )
}

function AccountTable({ accounts }: { accounts: Account[] }) {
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
              {monthLabel(LATEST_MONTH)}
            </th>
          </tr>
        </thead>
        <tbody>
          {accounts.map((a) => (
            <tr key={a.id} className="border-b last:border-0">
              <td className="py-3">
                <span className="font-medium">{a.name}</span>
                <span className="block text-muted-foreground">
                  {a.closed ? `${a.institution}, closed ${monthLabel(a.closed)}` : a.institution}
                  <span className="sm:hidden">, {TYPE_LABEL[a.type].toLowerCase()}</span>
                </span>
              </td>
              <td className="hidden py-3 sm:table-cell">{TYPE_LABEL[a.type]}</td>
              <td className="py-3">{ownerName(a)}</td>
              <td className="hidden py-3 sm:table-cell">{a.liquid ? 'Yes' : 'No'}</td>
              <td className={cn('py-3 text-right tabular-nums', !a.active && 'text-muted-foreground')}>
                {a.active ? euro(balance(a.id, LATEST_MONTH) ?? 0) : euro(0)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function AccountDialog() {
  const [shared, setShared] = useState(true)
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button>
          <Plus /> Add account
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add account</DialogTitle>
          <DialogDescription>It shows up in the monthly entry from {monthLabel(ENTRY_MONTH)} on.</DialogDescription>
        </DialogHeader>
        <form className="grid gap-4" onSubmit={(e) => e.preventDefault()}>
          <div className="grid gap-2">
            <Label htmlFor="acc-name">Name</Label>
            <Input id="acc-name" placeholder="Holiday savings" />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="acc-inst">Bank or provider</Label>
            <Input id="acc-inst" placeholder="Spaarbank" />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="acc-type">Type</Label>
            <Select defaultValue="savings">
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
            <Switch id="acc-liquid" defaultChecked />
          </div>
          <div className="flex items-center justify-between gap-4">
            <Label htmlFor="acc-shared" className="flex-col items-start gap-0.5">
              Shared with the household
              <span className="font-normal text-muted-foreground">{shared ? 'Everyone in the household sees it' : 'Only you see it'}</span>
            </Label>
            <Switch id="acc-shared" checked={shared} onCheckedChange={setShared} />
          </div>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">Cancel</Button>
            </DialogClose>
            <DialogClose asChild>
              <Button type="submit">Add account</Button>
            </DialogClose>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/* ------------------------------------------------------------- returns */

function Returns() {
  const accounts = visibleAccounts('all', { includeClosed: false })
  return (
    <>
      <SectionHead
        title="Expected returns"
        description="The yearly rate you expect per account. A new rate starts from the month you choose, so earlier months keep the rate you had then."
      />
      <ul className="divide-y border-y">
        {accounts.map((a) => {
          const history = returnAssumptions.filter((r) => r.accountId === a.id).sort((x, y) => y.validFrom.localeCompare(x.validFrom))
          return (
            <li key={a.id} className="grid gap-3 py-4 sm:grid-cols-[1fr_auto_auto] sm:items-center sm:gap-8">
              <div>
                <p className="font-medium">{a.name}</p>
                <p className="text-sm text-muted-foreground">{a.kind === 'liability' ? 'Interest you pay' : a.institution}</p>
              </div>
              <ol className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground sm:justify-end" aria-label={`Rate history for ${a.name}`}>
                {history.slice(1, 4).map((r) => (
                  <li key={r.validFrom} className="tabular-nums">
                    <span className="line-through decoration-muted-foreground/40">{percent(r.rate)}</span> from {monthLabel(r.validFrom)}
                  </li>
                ))}
              </ol>
              <div className="flex items-center gap-4 sm:justify-end">
                <div className="text-right">
                  <p className="text-xl figure font-semibold tabular-nums">{percent(rateAt(a.id, LATEST_MONTH))}</p>
                  <p className="text-xs text-muted-foreground">since {monthLabel(history[0]?.validFrom ?? a.opened)}</p>
                </div>
                <RateDialog account={a} />
              </div>
            </li>
          )
        })}
      </ul>
    </>
  )
}

function RateDialog({ account }: { account: Account }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          Change
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New rate for {account.name}</DialogTitle>
          <DialogDescription>Months before the start month keep their old rate.</DialogDescription>
        </DialogHeader>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => e.preventDefault()}>
          <div className="grid gap-2">
            <Label htmlFor="rate">Yearly rate</Label>
            <div className="relative">
              <Input
                id="rate"
                inputMode="decimal"
                defaultValue={(rateAt(account.id, LATEST_MONTH) * 100).toLocaleString('nl-NL')}
                className="pr-7 text-right tabular-nums"
              />
              <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-muted-foreground">%</span>
            </div>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="from">Starts in</Label>
            <Input id="from" type="month" defaultValue={ENTRY_MONTH.slice(0, 7)} />
          </div>
          <DialogFooter className="sm:col-span-2">
            <DialogClose asChild>
              <Button variant="outline">Cancel</Button>
            </DialogClose>
            <DialogClose asChild>
              <Button type="submit">Save rate</Button>
            </DialogClose>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/* ------------------------------------------------------------- buckets */

function bucketValue(b: (typeof buckets)[number], at: Month) {
  return b.amountCents + (b.monthlyCents && b.since ? b.monthlyCents * (monthsSince(b.since, at) + 1) : 0)
}

function Buckets() {
  const reserved = buckets.reduce((s, b) => s + bucketValue(b, LATEST_MONTH), 0)
  const liquidSavings = visibleAccounts('all')
    .filter((a) => a.type === 'savings')
    .reduce((s, a) => s + (balance(a.id, LATEST_MONTH) ?? 0), 0)
  return (
    <>
      <SectionHead
        title="Buckets"
        description="Savings you have set aside for something. They stay in your net worth, but not in what is free to spend."
        action={
          <Button>
            <Plus /> Add bucket
          </Button>
        }
      />
      <dl className="mb-8 grid max-w-xl grid-cols-2 gap-6">
        <div>
          <dt className="text-sm text-muted-foreground">Set aside</dt>
          <dd className="mt-1 text-2xl figure font-semibold tabular-nums">{euro(reserved)}</dd>
        </div>
        <div>
          <dt className="text-sm text-muted-foreground">Savings free to spend</dt>
          <dd className="mt-1 text-2xl figure font-semibold tabular-nums">{euro(liquidSavings - reserved)}</dd>
        </div>
      </dl>
      <ul className="max-w-3xl divide-y border-y">
        {buckets.map((b) => (
          <li key={b.id} className="flex items-center justify-between gap-4 py-4">
            <div>
              <p className="font-medium">{b.name}</p>
              <p className="text-sm text-muted-foreground">
                {b.monthlyCents && b.since ? `Grows ${euro(b.monthlyCents)} a month since ${monthLabel(b.since)}` : 'Fixed amount'}
              </p>
            </div>
            <p className="text-lg font-semibold tabular-nums">{euro(bucketValue(b, LATEST_MONTH))}</p>
          </li>
        ))}
      </ul>
    </>
  )
}

/* ------------------------------------------------------------ one-offs */

function OneOffs() {
  return (
    <>
      <SectionHead
        title="One-off months"
        description="Months with an unusual change, like a house purchase or a bonus. They are left out of the 12-month average, so it shows your usual pace."
        action={
          <Button>
            <Plus /> Mark a month
          </Button>
        }
      />
      <ul className="max-w-3xl divide-y border-y">
        {[...oneOffMonths].reverse().map((o) => (
          <li key={o.month} className="grid grid-cols-[7rem_1fr] gap-4 py-4">
            <p className="font-medium tabular-nums">{monthLabel(o.month)}</p>
            <p className="text-muted-foreground">{o.note}</p>
          </li>
        ))}
      </ul>
    </>
  )
}
