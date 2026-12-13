import { CalendarPlus, ChartLine, Landmark, Settings, Telescope, Users } from 'lucide-react'
import { NavLink, Outlet } from 'react-router'
import { BrandMark, Wordmark } from '@/components/brand'
import { monthName } from '@/lib/format'
import { currentMonth, useLedger } from '@/lib/ledger'
import { useSession } from '@/lib/session'
import { cn, initials } from '@/lib/utils'

type NavItem = { to: string; label: string; short?: string; icon: typeof ChartLine; end?: boolean; now?: boolean; mobileHidden?: boolean }

const navFor = (entryLabel: string | null): NavItem[] => [
  { to: '/', label: 'Overview', icon: ChartLine, end: true },
  ...(entryLabel ? [{ to: '/enter', label: entryLabel, short: 'Enter', icon: CalendarPlus, now: true }] : []),
  { to: '/accounts', label: 'Accounts', icon: Landmark },
  { to: '/planner', label: 'Planner', icon: Telescope },
  { to: '/household', label: 'Household', icon: Users },
  { to: '/settings', label: 'Settings', icon: Settings, mobileHidden: true },
]

export function AppShell() {
  const me = useSession()
  const { ledger } = useLedger()
  // Viewers change nothing, so they get no entry form.
  const nav = navFor(me.role === 'viewer' ? null : `Enter ${monthName(ledger?.entry ?? currentMonth())}`)
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[15rem_1fr]">
      <a
        href="#main"
        className="sr-only rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50"
      >
        Skip to content
      </a>

      {/* Desktop rail */}
      <aside className="sticky top-0 hidden h-dvh flex-col border-r bg-card/60 px-4 py-6 lg:flex">
        <div className="flex items-center gap-2.5 px-2">
          <BrandMark />
          <Wordmark />
        </div>
        <p className="mt-1 px-2 pl-[3.1rem] text-xs text-muted-foreground">{me.household.name}</p>

        <nav aria-label="Main" className="mt-10 flex flex-col gap-0.5">
          {nav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
                  isActive && 'bg-secondary text-foreground',
                )
              }
            >
              <item.icon className={cn('size-4', item.now && 'text-now')} aria-hidden="true" />
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="mt-auto flex items-center gap-3 px-2">
          <span className="grid size-8 place-items-center rounded-full bg-secondary text-xs font-semibold">{initials(me.user.name)}</span>
          <div className="min-w-0 text-sm">
            <p className="truncate font-medium">{me.user.name}</p>
            <p className="text-xs text-muted-foreground capitalize">{me.role}</p>
          </div>
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-20 flex items-center justify-between border-b bg-background/90 px-4 py-3 backdrop-blur lg:hidden">
        <div className="flex items-center gap-2">
          <BrandMark className="size-7" />
          <Wordmark className="text-base" />
        </div>
        <NavLink to="/settings" aria-label="Settings" className="grid size-9 place-items-center rounded-md text-muted-foreground hover:bg-accent">
          <Settings className="size-4" />
        </NavLink>
      </header>

      <main id="main" className="min-w-0 px-4 pt-6 pb-28 sm:px-6 lg:px-10 lg:pt-10 lg:pb-16">
        <div className="max-w-6xl">
          <Outlet />
        </div>
      </main>

      {/* Mobile tab bar */}
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
      >
        {nav
          .filter((i) => !i.mobileHidden)
          .map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
                  'flex flex-col items-center gap-1 py-2.5 text-[0.7rem] font-medium text-muted-foreground focus-visible:bg-accent focus-visible:outline-none',
                  isActive && 'text-foreground',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <span className={cn('grid h-7 w-12 place-items-center rounded-full', isActive && 'bg-secondary')}>
                    <item.icon className={cn('size-[1.15rem]', item.now && 'text-now')} aria-hidden="true" />
                  </span>
                  {item.short ?? item.label}
                </>
              )}
            </NavLink>
          ))}
      </nav>
    </div>
  )
}

export function PageHeader({ title, description, actions }: { title: string; description?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="max-w-2xl">
        <h1 className="text-3xl font-semibold tracking-tight condensed sm:text-4xl">{title}</h1>
        {description && <p className="mt-2 text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}
