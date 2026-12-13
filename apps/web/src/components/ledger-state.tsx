import { CalendarPlus, Landmark, Upload } from 'lucide-react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { monthName } from '@/lib/format'
import type { Ledger } from '@/lib/ledger'
import { useSession } from '@/lib/session'

/** While the ledger loads: keeps the page height, says nothing. */
export function LedgerLoading() {
  return <div className="min-h-[60dvh]" aria-busy="true" />
}

export function LedgerError() {
  return (
    <p role="alert" className="max-w-md text-muted-foreground">
      Your balances couldn't be loaded. Check your connection and reload the page.
    </p>
  )
}

/** Shown on pages that need balances, before there are any. */
export function NoBalancesYet({ ledger }: { ledger: Ledger }) {
  const { role } = useSession()
  const hasAccounts = ledger.accounts.length > 0
  return (
    <div className="max-w-xl py-10">
      <h2 className="text-2xl font-semibold tracking-tight condensed">No balances yet</h2>
      <p className="mt-2 text-muted-foreground">
        {hasAccounts
          ? `Enter what each account holds, and this page fills in from your first complete month.`
          : role === 'viewer'
            ? 'Nothing has been entered in this household yet.'
            : 'Import the history from the sheet, or add your accounts and enter this month.'}
      </p>
      {role !== 'viewer' && (
        <div className="mt-6 flex flex-wrap gap-2">
          {hasAccounts ? (
            <Button asChild className="bg-now text-now-foreground hover:bg-now/90">
              <Link to="/enter">
                <CalendarPlus /> Enter {monthName(ledger.entry)}
              </Link>
            </Button>
          ) : (
            <>
              {role === 'owner' && (
                <Button asChild>
                  <Link to="/import">
                    <Upload /> Import the sheet
                  </Link>
                </Button>
              )}
              <Button asChild variant="outline">
                <Link to="/accounts">
                  <Landmark /> Add accounts
                </Link>
              </Button>
            </>
          )}
        </div>
      )}
    </div>
  )
}
