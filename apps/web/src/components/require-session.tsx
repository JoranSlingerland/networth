import { Navigate, Outlet, useLocation } from 'react-router'
import { useMe } from '@/lib/session'

/** Renders its child routes only when signed in; otherwise goes to sign-in and comes back after. */
export function RequireSession() {
  const { data: me, isPending, error } = useMe()
  const location = useLocation()
  if (isPending) return <div className="min-h-dvh" aria-busy="true" />
  if (error) {
    return (
      <div className="grid min-h-dvh place-items-center px-4 text-center">
        <p className="max-w-sm text-muted-foreground">Networth can't reach its server right now. Check your connection and reload the page.</p>
      </div>
    )
  }
  if (!me) {
    const next = location.pathname + location.search
    return <Navigate to={next === '/' ? '/sign-in' : `/sign-in?next=${encodeURIComponent(next)}`} replace />
  }
  return <Outlet />
}
