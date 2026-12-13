import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, KeyRound, LogOut, Monitor, Moon, Smartphone, Sun, Upload } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import { PageHeader } from '@/components/app-shell'
import { Button } from '@/components/ui/button'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { authClient, deviceName, passkeyError } from '@/lib/auth-client'
import { dayLabel } from '@/lib/format'
import { useSession } from '@/lib/session'
import { useUi, type Theme } from '@/lib/store'

/** "Firefox on Windows", from a user agent string. Good enough to recognise your own devices. */
function describeAgent(ua: string | null | undefined) {
  if (!ua) return { name: 'Unknown device', mobile: false }
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser'
  const os = /iPhone|iPad/.test(ua)
    ? 'iOS'
    : /Android/.test(ua)
      ? 'Android'
      : /Mac OS X/.test(ua)
        ? 'macOS'
        : /Windows/.test(ua)
          ? 'Windows'
          : /Linux/.test(ua)
            ? 'Linux'
            : ''
  return { name: os ? `${browser} on ${os}` : browser, mobile: /Mobile|iPhone|Android/.test(ua) }
}

const iso = (d: Date | string) => (typeof d === 'string' ? d : d.toISOString())

function Problem({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="mt-3 text-sm text-loss">
      {children}
    </p>
  )
}

function Section({ id, title, description, children }: { id: string; title: string; description?: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="grid gap-4 border-t py-8 md:grid-cols-[16rem_1fr] md:gap-10">
      <div>
        <h2 id={id} className="font-semibold">
          {title}
        </h2>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  )
}

export function Settings() {
  const { theme, setTheme } = useUi()
  const { role } = useSession()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [passkeyProblem, setPasskeyProblem] = useState<string>()

  const passkeys = useQuery({
    queryKey: ['passkeys'],
    queryFn: async () => {
      const { data, error } = await authClient.passkey.listUserPasskeys()
      if (error) throw new Error(error.message)
      return data
    },
  })
  const sessions = useQuery({
    queryKey: ['sessions'],
    queryFn: async () => {
      const [list, current] = await Promise.all([authClient.listSessions(), authClient.getSession()])
      if (list.error) throw new Error(list.error.message)
      return { list: list.data, currentToken: current.data?.session.token }
    },
  })

  const addPasskey = useMutation({
    mutationFn: async () => {
      const { error } = await authClient.passkey.addPasskey({ name: deviceName() })
      if (error) throw new Error(passkeyError(error, 'save'))
    },
    onMutate: () => setPasskeyProblem(undefined),
    onError: (e) => setPasskeyProblem(e.message),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['passkeys'] }),
  })
  const removePasskey = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await authClient.passkey.deletePasskey({ id })
      if (error) throw new Error(error.message ?? 'Could not remove the passkey.')
    },
    onMutate: () => setPasskeyProblem(undefined),
    onError: (e) => setPasskeyProblem(e.message),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['passkeys'] }),
  })
  const signOutDevice = useMutation({
    mutationFn: (token: string) => authClient.revokeSession({ token }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['sessions'] }),
  })
  const signOut = useMutation({
    mutationFn: () => authClient.signOut(),
    onSuccess: () => {
      queryClient.clear()
      void navigate('/sign-in', { replace: true })
    },
  })

  const keys = passkeys.data ?? []
  const lastKey = keys.length === 1

  return (
    <>
      <PageHeader title="Settings" />
      <div className="max-w-4xl">
        <Section id="appearance" title="Appearance">
          <ToggleGroup type="single" variant="outline" value={theme} onValueChange={(v) => v && setTheme(v as Theme)} aria-label="Theme">
            <ToggleGroupItem value="system" className="gap-2 px-3 data-[state=on]:bg-secondary">
              <Monitor className="size-4" /> System
            </ToggleGroupItem>
            <ToggleGroupItem value="light" className="gap-2 px-3 data-[state=on]:bg-secondary">
              <Sun className="size-4" /> Light
            </ToggleGroupItem>
            <ToggleGroupItem value="dark" className="gap-2 px-3 data-[state=on]:bg-secondary">
              <Moon className="size-4" /> Dark
            </ToggleGroupItem>
          </ToggleGroup>
        </Section>

        <Section id="passkeys" title="Passkeys" description="Sign in with your fingerprint, face or device PIN. Keep at least two, on different devices.">
          {passkeys.isPending ? null : keys.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              You have no passkey yet. Without one you can only sign in with an email link or a recovery link from the owner.
            </p>
          ) : (
            <ul className="divide-y border-y text-sm">
              {keys.map((p) => (
                <li key={p.id} className="flex items-center gap-3 py-3">
                  <KeyRound className="size-4 text-muted-foreground" aria-hidden="true" />
                  <span className="flex-1">
                    <span className="font-medium">{p.name || 'Passkey'}</span>
                    <span className="block text-muted-foreground">
                      Added {dayLabel(iso(p.createdAt))}
                      {p.backedUp ? ', synced to your password manager' : ', on this device only'}
                    </span>
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={lastKey || removePasskey.isPending}
                    title={lastKey ? 'Add another passkey before removing your last one' : undefined}
                    onClick={() => removePasskey.mutate(p.id)}
                  >
                    Remove
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {lastKey && <p className="mt-3 text-sm text-muted-foreground">This is your only passkey. Add another before you can remove it.</p>}
          {passkeyProblem && <Problem>{passkeyProblem}</Problem>}
          <Button variant="outline" className="mt-4" disabled={addPasskey.isPending} onClick={() => addPasskey.mutate()}>
            Add a passkey on this device
          </Button>
        </Section>

        <Section id="sessions" title="Signed-in devices" description="Lost a phone? Sign it out here.">
          <ul className="divide-y border-y text-sm">
            {(sessions.data?.list ?? []).map((s) => {
              const agent = describeAgent(s.userAgent)
              const current = s.token === sessions.data?.currentToken
              const Icon = agent.mobile ? Smartphone : Monitor
              return (
                <li key={s.id} className="flex items-center gap-3 py-3">
                  <Icon className="size-4 text-muted-foreground" aria-hidden="true" />
                  <span className="flex-1">
                    <span className="font-medium">{current ? `${agent.name}, this browser` : agent.name}</span>
                    <span className="block text-muted-foreground">
                      {current ? 'Active now' : `Signed in ${dayLabel(iso(s.createdAt))}, last active ${dayLabel(iso(s.updatedAt))}`}
                    </span>
                  </span>
                  {!current && (
                    <Button variant="ghost" size="sm" disabled={signOutDevice.isPending} onClick={() => signOutDevice.mutate(s.token)}>
                      Sign out
                    </Button>
                  )}
                </li>
              )
            })}
          </ul>
        </Section>

        <Section id="data" title="Your data" description="Everything stays on your own server.">
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled title="Not built yet">
              <Download /> Export balances as CSV
            </Button>
            {role === 'owner' && (
              <Button variant="outline" asChild>
                <Link to="/import">
                  <Upload /> Import sheet history
                </Link>
              </Button>
            )}
          </div>
          {role === 'owner' && (
            <p className="mt-3 text-sm text-muted-foreground">Brings in the Vermogen tracker V3 history once, into a household without accounts.</p>
          )}
        </Section>

        <Section id="account" title="Sign out">
          <Button variant="outline" disabled={signOut.isPending} onClick={() => signOut.mutate()}>
            <LogOut /> Sign out of this browser
          </Button>
        </Section>
      </div>
    </>
  )
}
