import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useEffect } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router'
import { AppShell } from '@/components/app-shell'
import { RequireSession } from '@/components/require-session'
import { TooltipProvider } from '@/components/ui/tooltip'
import { ApiError } from '@/lib/api'
import { applyTheme, useUi } from '@/lib/store'
import { Accounts } from '@/pages/accounts'
import { EnterMonth } from '@/pages/enter-month'
import { Household } from '@/pages/household'
import { ImportSheet } from '@/pages/import-sheet'
import { Overview } from '@/pages/overview'
import { Planner } from '@/pages/planner'
import { Settings } from '@/pages/settings'
import { AcceptInvite, NotFound, SignIn } from '@/pages/sign-in'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // A 4xx won't fix itself by asking again.
      retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 2,
      refetchOnWindowFocus: true,
    },
  },
})

export function App() {
  const theme = useUi((s) => s.theme)
  useEffect(() => {
    applyTheme(theme)
    if (theme !== 'system') return
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => applyTheme('system')
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [theme])

  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <BrowserRouter>
          <Routes>
            <Route path="sign-in" element={<SignIn />} />
            <Route path="invite/:token" element={<AcceptInvite />} />
            <Route element={<RequireSession />}>
              <Route element={<AppShell />}>
                <Route index element={<Overview />} />
                <Route path="enter" element={<EnterMonth />} />
                <Route path="accounts" element={<Accounts />} />
                <Route path="planner" element={<Planner />} />
                <Route path="household" element={<Household />} />
                <Route path="settings" element={<Settings />} />
                <Route path="import" element={<ImportSheet />} />
                <Route path="*" element={<NotFound />} />
              </Route>
            </Route>
          </Routes>
        </BrowserRouter>
      </TooltipProvider>
    </QueryClientProvider>
  )
}
