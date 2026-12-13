import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Copy, KeyRound, Link2, MoreHorizontal, Pencil } from 'lucide-react'
import { PageHeader } from '@/components/app-shell'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { api, ApiError, type HouseholdData, type NewLink, type Role } from '@/lib/api'
import { dayLabel } from '@/lib/format'
import { useSession } from '@/lib/session'
import { field, initials } from '@/lib/utils'

const ROLES: { value: Role; label: string; can: string }[] = [
  { value: 'owner', label: 'Owner', can: 'Manages people, accounts and settings, and enters balances' },
  { value: 'member', label: 'Member', can: 'Enters balances and sees shared accounts plus their own' },
  { value: 'viewer', label: 'Viewer', can: 'Sees shared accounts, changes nothing' },
]

const STATUS_TEXT = { pending: 'Expires', used: 'Used', expired: 'Expired', revoked: 'Revoked' } as const

type Member = HouseholdData['members'][number]

const message = (error: unknown) => (error instanceof ApiError ? error.message : 'Could not reach the server. Try again.')

function CopyLink({ link, note }: { link: NewLink; note: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <output className="mt-5 flex flex-wrap items-center gap-2 rounded-md border bg-card p-3">
      <code className="min-w-0 flex-1 truncate text-sm">{link.url}</code>
      <Button
        variant="outline"
        size="sm"
        onClick={() => {
          void navigator.clipboard?.writeText(link.url)
          setCopied(true)
        }}
      >
        {copied ? <Check /> : <Copy />}
        {copied ? 'Copied' : 'Copy link'}
      </Button>
      <p className="w-full text-xs text-muted-foreground">
        {note} It works once, until {dayLabel(link.expiresAt)}.
      </p>
    </output>
  )
}

function passkeyNote(members: Member[]) {
  const none = members.filter((m) => m.passkeys === 0)
  const one = members.filter((m) => m.passkeys === 1)
  const name = (m: Member) => (m.isYou ? 'You have' : `${m.name} has`)
  if (none.length) return `${none.map(name).join(', ')} no passkey yet, and can only get in with an email or recovery link.`
  if (one.length) return `${one.map(name).join(', ')} one passkey. A second one, on another device, prevents being locked out.`
  return undefined
}

function RenameDialog({ current, open, onOpenChange }: { current: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  const queryClient = useQueryClient()
  const rename = useMutation({
    mutationFn: (name: string) => api('/household', { method: 'PATCH', body: { name } }),
    onSuccess: async () => {
      await queryClient.invalidateQueries()
      onOpenChange(false)
    },
  })
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            rename.mutate(field(new FormData(e.currentTarget), 'name'))
          }}
        >
          <DialogHeader>
            <DialogTitle>Rename the household</DialogTitle>
            <DialogDescription>Everyone in the household sees this name.</DialogDescription>
          </DialogHeader>
          <div className="my-6 grid gap-2">
            <Label htmlFor="household-name">Name</Label>
            <Input id="household-name" name="name" defaultValue={current} required maxLength={80} />
            {rename.error && (
              <p role="alert" className="text-sm text-loss">
                {message(rename.error)}
              </p>
            )}
          </div>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" disabled={rename.isPending}>
              Save name
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function RemoveDialog({ member, onClose }: { member: Member | undefined; onClose: () => void }) {
  const queryClient = useQueryClient()
  const remove = useMutation({
    mutationFn: (userId: string) => api(`/household/members/${userId}`, { method: 'DELETE' }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['household'] })
      onClose()
    },
  })
  return (
    <Dialog open={Boolean(member)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Remove {member?.name}?</DialogTitle>
          <DialogDescription>
            They are signed out everywhere and their passkeys are deleted. Balances they entered on shared accounts stay. To let them back in, send a new
            invite.
          </DialogDescription>
        </DialogHeader>
        {remove.error && (
          <p role="alert" className="text-sm text-loss">
            {message(remove.error)}
          </p>
        )}
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Keep {member?.name}</Button>
          </DialogClose>
          <Button variant="destructive" disabled={remove.isPending} onClick={() => member && remove.mutate(member.userId)}>
            Remove from household
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function Household() {
  const me = useSession()
  const owner = me.role === 'owner'
  const queryClient = useQueryClient()
  const { data, isPending, error } = useQuery({ queryKey: ['household'], queryFn: () => api<HouseholdData>('/household') })

  const [inviteRole, setInviteRole] = useState<Role>('member')
  const [invite, setInvite] = useState<{ link: NewLink; role: Role }>()
  const [recovery, setRecovery] = useState<{ link: NewLink; name: string }>()
  const [renaming, setRenaming] = useState(false)
  const [removing, setRemoving] = useState<Member>()

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['household'] })
  const setRole = useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: Role }) => api(`/household/members/${userId}`, { method: 'PATCH', body: { role } }),
    onSettled: refresh,
  })
  const createInvite = useMutation({
    mutationFn: (role: Role) => api<NewLink>('/household/invites', { body: { role } }),
    onSuccess: (link, role) => {
      setInvite({ link, role })
      void refresh()
    },
  })
  const createRecovery = useMutation({
    mutationFn: (m: Member) => api<NewLink>(`/household/members/${m.userId}/recovery-link`, { method: 'POST' }),
    onSuccess: (link, m) => {
      setRecovery({ link, name: m.name })
      void refresh()
    },
  })
  const revoke = useMutation({
    mutationFn: (id: string) => api(`/household/invites/${id}`, { method: 'DELETE' }),
    onSettled: refresh,
  })
  const failed = setRole.error ?? createRecovery.error ?? revoke.error

  if (isPending) return <PageHeader title={me.household.name} />
  if (error || !data) {
    return (
      <>
        <PageHeader title={me.household.name} />
        <p role="alert">{message(error)}</p>
      </>
    )
  }

  const note = passkeyNote(data.members)

  return (
    <>
      <PageHeader
        title={data.household.name}
        description="The people who share this household. Everyone signs in with their own passkey."
        actions={
          owner && (
            <Button variant="outline" onClick={() => setRenaming(true)}>
              <Pencil /> Rename
            </Button>
          )
        }
      />

      <section aria-labelledby="people" className="max-w-3xl">
        <h2 id="people" className="sr-only">
          People
        </h2>
        <ul className="divide-y border-y">
          {data.members.map((m) => (
            <li key={m.userId} className="flex flex-wrap items-center gap-4 py-4">
              <span className="grid size-10 place-items-center rounded-full bg-secondary text-sm font-semibold">{initials(m.name)}</span>
              <div className="min-w-0 flex-1">
                <p className="font-medium">
                  {m.name}
                  {m.isYou && <span className="ml-2 text-sm font-normal text-muted-foreground">you</span>}
                </p>
                <p className="flex flex-wrap items-center gap-x-1.5 text-sm text-muted-foreground">
                  <span className="truncate">{m.email}</span>
                  <span className="flex items-center gap-1.5">
                    <KeyRound className="ml-1 size-3.5" aria-hidden="true" />
                    {m.passkeys} {m.passkeys === 1 ? 'passkey' : 'passkeys'}
                  </span>
                </p>
              </div>
              {owner && !m.isYou ? (
                <div className="flex items-center gap-1">
                  <Select value={m.role} onValueChange={(role) => setRole.mutate({ userId: m.userId, role: role as Role })}>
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
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" aria-label={`More for ${m.name}`}>
                        <MoreHorizontal />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => createRecovery.mutate(m)}>Make a recovery link</DropdownMenuItem>
                      <DropdownMenuItem variant="destructive" onSelect={() => setRemoving(m)}>
                        Remove from household
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              ) : (
                <p className="w-36 text-sm capitalize">{m.role}</p>
              )}
            </li>
          ))}
        </ul>
        {failed && (
          <p role="alert" className="mt-3 text-sm text-loss">
            {message(failed)}
          </p>
        )}
        {note && <p className="mt-3 text-sm text-muted-foreground">{note}</p>}
        {recovery && (
          <CopyLink
            link={recovery.link}
            note={`Send this to ${recovery.name} yourself. It signs them in once so they can save a new passkey; any earlier recovery link stops working.`}
          />
        )}
      </section>

      {owner && (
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
                      checked={inviteRole === r.value}
                      onChange={() => setInviteRole(r.value)}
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
            <Button disabled={createInvite.isPending} onClick={() => createInvite.mutate(inviteRole)}>
              <Link2 /> Create invite link
            </Button>
          </div>

          {createInvite.error && (
            <p role="alert" className="mt-3 text-sm text-loss">
              {message(createInvite.error)}
            </p>
          )}
          {invite && <CopyLink link={invite.link} note={`For a ${invite.role}. Send it yourself, to one person.`} />}

          {data.invites.length > 0 && (
            <div className="mt-8">
              <h3 className="text-sm font-medium">Links you made</h3>
              <ul className="mt-2 divide-y border-y text-sm">
                {data.invites.map((i) => (
                  <li key={i.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3">
                    <span>
                      {i.forUserId ? 'Recovery link' : `${i.role[0]!.toUpperCase()}${i.role.slice(1)} invite`}, made {dayLabel(i.createdAt)}
                      {i.usedByName && <span className="text-muted-foreground">, used by {i.usedByName}</span>}
                    </span>
                    <span className="flex items-center gap-3 text-muted-foreground">
                      {i.status === 'pending' ? `${STATUS_TEXT.pending} ${dayLabel(i.expiresAt)}` : STATUS_TEXT[i.status]}
                      {i.status === 'pending' && (
                        <Button variant="ghost" size="sm" disabled={revoke.isPending} onClick={() => revoke.mutate(i.id)}>
                          Revoke
                        </Button>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {owner && <RenameDialog current={data.household.name} open={renaming} onOpenChange={setRenaming} />}
      <RemoveDialog member={removing} onClose={() => setRemoving(undefined)} />
    </>
  )
}
