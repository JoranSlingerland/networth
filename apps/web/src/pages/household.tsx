import { useState } from 'react'
import { Check, Copy, KeyRound, Link2 } from 'lucide-react'
import { PageHeader } from '@/components/app-shell'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { dayLabel } from '@/lib/format'
import { initials } from '@/lib/utils'
import { household, members, pendingInvites, type Role } from '@/mock/household'

const ROLES: { value: Role; label: string; can: string }[] = [
  { value: 'owner', label: 'Owner', can: 'Manages people, accounts and settings, and enters balances' },
  { value: 'member', label: 'Member', can: 'Enters balances and sees shared accounts plus their own' },
  { value: 'viewer', label: 'Viewer', can: 'Sees shared accounts, changes nothing' },
]

export function Household() {
  const [role, setRole] = useState<Role>('member')
  const [link, setLink] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  return (
    <>
      <PageHeader title={household.name} description="The people who share this household. Everyone signs in with their own passkey." />

      <section aria-labelledby="people" className="max-w-3xl">
        <h2 id="people" className="sr-only">
          People
        </h2>
        <ul className="divide-y border-y">
          {members.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-4 py-4">
              <span className="grid size-10 place-items-center rounded-full bg-secondary text-sm font-semibold">{initials(m.name)}</span>
              <div className="min-w-0 flex-1">
                <p className="font-medium">
                  {m.name}
                  {m.you && <span className="ml-2 text-sm font-normal text-muted-foreground">you</span>}
                </p>
                <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                  {m.email}
                  <KeyRound className="ml-2 size-3.5" aria-hidden="true" />
                  {m.passkeys} {m.passkeys === 1 ? 'passkey' : 'passkeys'}
                </p>
              </div>
              {m.you ? (
                <p className="w-36 text-sm capitalize">{m.role}</p>
              ) : (
                <Select defaultValue={m.role}>
                  <SelectTrigger className="w-36" aria-label={`Role for ${m.name}`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ROLES.map((r) => (
                      <SelectItem key={r.value} value={r.value}>
                        {r.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </li>
          ))}
        </ul>
        {members.some((m) => m.passkeys < 2) && (
          <p className="mt-3 text-sm text-muted-foreground">Noor has one passkey. A second one, on another device, keeps them from being locked out.</p>
        )}
      </section>

      <section aria-labelledby="invite" className="mt-14 max-w-3xl">
        <h2 id="invite" className="text-lg font-semibold tracking-tight">
          Invite someone
        </h2>
        <p className="mt-0.5 text-sm text-muted-foreground">Invite links work once and expire after 7 days. There is no open sign-up.</p>

        <div className="mt-5 grid gap-6 md:grid-cols-[1fr_auto] md:items-end">
          <fieldset>
            <legend className="mb-2 text-sm font-medium">Role</legend>
            <div className="grid gap-2">
              {ROLES.filter((r) => r.value !== 'owner').map((r) => (
                <Label
                  key={r.value}
                  className="flex cursor-pointer items-start gap-3 rounded-md border p-3 font-normal has-[:checked]:border-primary has-[:checked]:bg-secondary has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50"
                >
                  <input
                    type="radio"
                    name="role"
                    value={r.value}
                    checked={role === r.value}
                    onChange={() => setRole(r.value)}
                    className="mt-1 accent-[var(--primary)]"
                  />
                  <span>
                    <span className="font-medium">{r.label}</span>
                    <span className="block text-muted-foreground">{r.can}</span>
                  </span>
                </Label>
              ))}
            </div>
          </fieldset>
          <Button
            onClick={() => {
              setCopied(false)
              setLink(`${location.origin}/invite/7Hq2-vXk9-pL4m`)
            }}
          >
            <Link2 /> Create invite link
          </Button>
        </div>

        {link && (
          <output className="mt-5 flex flex-wrap items-center gap-2 rounded-md border bg-card p-3">
            <code className="min-w-0 flex-1 truncate text-sm">{link}</code>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                void navigator.clipboard?.writeText(link)
                setCopied(true)
              }}
            >
              {copied ? <Check /> : <Copy />}
              {copied ? 'Copied' : 'Copy link'}
            </Button>
            <p className="w-full text-xs text-muted-foreground">
              For a {role}. Send it yourself; it expires on {dayLabel('2026-12-20')}.
            </p>
          </output>
        )}

        {pendingInvites.length > 0 && (
          <div className="mt-8">
            <h3 className="text-sm font-medium">Earlier invites</h3>
            <ul className="mt-2 divide-y border-y text-sm">
              {pendingInvites.map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-4 py-3">
                  <span>
                    <span className="capitalize">{i.role}</span> invite, created {dayLabel(i.created)}
                  </span>
                  <span className="text-muted-foreground">Expired {dayLabel(i.expires)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </>
  )
}
