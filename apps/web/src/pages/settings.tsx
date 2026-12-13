import { Download, KeyRound, LogOut, Monitor, Moon, Smartphone, Sun, Upload } from 'lucide-react'
import { Link } from 'react-router'
import { PageHeader } from '@/components/app-shell'
import { Button } from '@/components/ui/button'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { dayLabel } from '@/lib/format'
import { useUi, type Theme } from '@/lib/store'

const passkeys = [
  { id: 'pk1', name: 'Laptop', added: '2026-01-04', lastUsed: '2026-12-13' },
  { id: 'pk2', name: 'Phone', added: '2026-01-04', lastUsed: '2026-12-01' },
]

const sessions = [
  { id: 's1', name: 'This browser', icon: Monitor, seen: 'Now', current: true },
  { id: 's2', name: 'Phone, installed app', icon: Smartphone, seen: dayLabel('2026-12-01') },
]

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
          <ul className="divide-y border-y text-sm">
            {passkeys.map((p) => (
              <li key={p.id} className="flex items-center gap-3 py-3">
                <KeyRound className="size-4 text-muted-foreground" aria-hidden="true" />
                <span className="flex-1">
                  <span className="font-medium">{p.name}</span>
                  <span className="block text-muted-foreground">
                    Added {dayLabel(p.added)}, last used {dayLabel(p.lastUsed)}
                  </span>
                </span>
                <Button variant="ghost" size="sm">
                  Remove
                </Button>
              </li>
            ))}
          </ul>
          <Button variant="outline" className="mt-4">
            Add a passkey
          </Button>
        </Section>

        <Section id="sessions" title="Signed-in devices" description="Lost a phone? Sign it out here; its saved balances are cleared on next open.">
          <ul className="divide-y border-y text-sm">
            {sessions.map((s) => (
              <li key={s.id} className="flex items-center gap-3 py-3">
                <s.icon className="size-4 text-muted-foreground" aria-hidden="true" />
                <span className="flex-1">
                  <span className="font-medium">{s.name}</span>
                  <span className="block text-muted-foreground">{s.current ? 'Active now' : `Last seen ${s.seen}`}</span>
                </span>
                {!s.current && (
                  <Button variant="ghost" size="sm">
                    Sign out
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </Section>

        <Section id="data" title="Your data" description="Everything stays on your own server. Export it any time.">
          <div className="flex flex-wrap gap-2">
            <Button variant="outline">
              <Download /> Export balances as CSV
            </Button>
            <Button variant="outline">
              <Upload /> Import sheet history
            </Button>
          </div>
        </Section>

        <Section id="account" title="Sign out">
          <Button variant="outline" asChild>
            <Link to="/sign-in">
              <LogOut /> Sign out of this browser
            </Link>
          </Button>
        </Section>
      </div>
    </>
  )
}
