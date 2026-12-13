import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { KeyRound, Mail } from 'lucide-react'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router'
import { BrandMark, Wordmark } from '@/components/brand'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { api, ApiError, type InvitePreview } from '@/lib/api'
import { authClient, deviceName, passkeyError } from '@/lib/auth-client'
import { dayLabel } from '@/lib/format'
import { safeNext, useMe } from '@/lib/session'
import { field } from '@/lib/utils'

/** The net worth line, drawn once behind the sign-in panel. */
function Backdrop() {
  return (
    <svg
      viewBox="0 0 1200 400"
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 w-full text-primary"
    >
      <path
        d="M0 360 C 120 350 180 330 260 335 S 420 300 500 290 S 640 300 700 250 S 860 230 940 170 S 1100 120 1200 60"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeOpacity="0.5"
        pathLength={1}
        className="draw-in"
      />
    </svg>
  )
}

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative grid min-h-dvh place-items-center overflow-hidden px-4 py-12">
      <Backdrop />
      <main className="relative w-full max-w-sm">
        <div className="mb-10 flex items-center gap-2.5">
          <BrandMark className="size-9" />
          <Wordmark className="text-xl" />
        </div>
        {children}
      </main>
    </div>
  )
}

function Problem({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="mt-4 rounded-md border border-loss/40 bg-loss/5 px-3 py-2 text-sm">
      {children}
    </p>
  )
}

export function SignIn() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [params] = useSearchParams()
  const next = safeNext(params.get('next'))
  const { data: me } = useMe()
  const { data: options } = useQuery({
    queryKey: ['auth-options'],
    queryFn: () => api<{ emailLinks: boolean }>('/auth-options'),
    staleTime: Infinity,
  })
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState(params.get('error') ? 'That sign-in link has expired or was already used. Ask for a new one below.' : undefined)
  const [emailMode, setEmailMode] = useState(Boolean(params.get('error')))
  const [sent, setSent] = useState(false)

  if (me) return <Navigate to={next} replace />

  async function signInWithPasskey() {
    setBusy(true)
    setProblem(undefined)
    const { error } = await authClient.signIn.passkey()
    setBusy(false)
    if (error) return setProblem(passkeyError(error, 'sign in'))
    await queryClient.invalidateQueries({ queryKey: ['me'] })
    void navigate(next, { replace: true })
  }

  async function sendLink(email: string) {
    setBusy(true)
    setProblem(undefined)
    const { error } = await authClient.signIn.magicLink({ email, callbackURL: next, errorCallbackURL: '/sign-in?error=link' })
    setBusy(false)
    if (error)
      return setProblem(error.status === 429 ? 'Too many links asked for. Wait a few minutes and try again.' : (error.message ?? 'The link could not be sent.'))
    setSent(true)
  }

  return (
    <Frame>
      <h1 className="text-3xl font-semibold tracking-tight condensed">Sign in</h1>
      <p className="mt-2 text-muted-foreground">Use the passkey on this device: your fingerprint, face or PIN.</p>

      <Button size="lg" className="mt-8 w-full" disabled={busy} onClick={() => void signInWithPasskey()}>
        <KeyRound /> Sign in with a passkey
      </Button>

      {problem && <Problem>{problem}</Problem>}

      {options?.emailLinks === false ? (
        <p className="mt-6 text-sm text-muted-foreground">Lost your passkey? Ask the household owner for a recovery link.</p>
      ) : !emailMode ? (
        <button
          type="button"
          onClick={() => setEmailMode(true)}
          className="mt-4 w-full rounded-md py-2 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          No passkey on this device? Get a sign-in link by email
        </button>
      ) : sent ? (
        <output className="mt-6 block rounded-md border bg-card p-4 text-sm">
          If that address belongs to a household member, a sign-in link is on its way. It works once, for 15 minutes.
        </output>
      ) : (
        <form
          className="mt-6 grid gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            void sendLink(field(new FormData(e.currentTarget), 'email'))
          }}
        >
          <Label htmlFor="email">Email address</Label>
          <Input id="email" name="email" type="email" autoComplete="email" required placeholder="you@example.nl" />
          <Button type="submit" variant="outline" disabled={busy}>
            <Mail /> Email me a sign-in link
          </Button>
        </form>
      )}
    </Frame>
  )
}

const ROLE_TEXT = {
  owner: "You'll be an owner: you invite the others, manage accounts and settings, and enter balances.",
  member: "You'll see the shared accounts and can add your own, which only you see.",
  viewer: "You'll see the shared accounts. Viewers can't change anything.",
} as const

export function AcceptInvite() {
  const { token = '' } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const preview = useQuery({
    queryKey: ['invite', token],
    queryFn: () => api<InvitePreview>(`/invites/${token}`),
    staleTime: Infinity,
    retry: false,
  })
  const [stage, setStage] = useState<'details' | 'passkey'>('details')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string>()

  async function accept(person?: { name: string; email: string }) {
    setBusy(true)
    setProblem(undefined)
    try {
      await api('/auth/invite/accept', { body: { token, ...person } })
      await queryClient.invalidateQueries({ queryKey: ['me'] })
      setStage('passkey')
    } catch (error) {
      setProblem(error instanceof ApiError ? error.message : 'Could not reach the server. Try again.')
    } finally {
      setBusy(false)
    }
  }

  const done = () => void navigate(preview.data?.kind === 'recovery' ? '/settings' : '/', { replace: true })

  async function savePasskey() {
    setBusy(true)
    setProblem(undefined)
    const { error } = await authClient.passkey.addPasskey({ name: deviceName() })
    setBusy(false)
    if (error) return setProblem(passkeyError(error, 'save'))
    done()
  }

  if (preview.isPending) return <Frame>{null}</Frame>

  if (preview.error || !preview.data) {
    return (
      <Frame>
        <h1 className="text-3xl font-semibold tracking-tight condensed">This link no longer works</h1>
        <p className="mt-2 text-muted-foreground">
          {preview.error instanceof ApiError && preview.error.status === 410
            ? 'It has expired or was already used. Ask the household owner for a new one.'
            : 'Could not check the link. Check your connection and reload.'}
        </p>
        <Button asChild variant="outline" className="mt-8">
          <Link to="/sign-in">Go to sign in</Link>
        </Button>
      </Frame>
    )
  }

  const invite = preview.data

  if (stage === 'passkey') {
    return (
      <Frame>
        <h1 className="text-3xl font-semibold tracking-tight condensed">Save a passkey on this device</h1>
        <p className="mt-2 text-muted-foreground">
          Next time you sign in with your fingerprint, face or device PIN. Your device keeps the key; the server only gets a public part.
        </p>
        <Button size="lg" className="mt-8 w-full" disabled={busy} onClick={() => void savePasskey()}>
          <KeyRound /> Save a passkey
        </Button>
        {problem && <Problem>{problem}</Problem>}
        <button
          type="button"
          onClick={done}
          className="mt-4 w-full rounded-md py-2 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          Not now, I'll add one in Settings
        </button>
      </Frame>
    )
  }

  if (invite.kind === 'recovery') {
    return (
      <Frame>
        <h1 className="text-3xl font-semibold tracking-tight condensed">Get back in, {invite.forName}</h1>
        <p className="mt-2 text-muted-foreground">
          This link signs you in to {invite.householdName} once, so you can save a new passkey. It works until {dayLabel(invite.expiresAt)}.
        </p>
        <Button size="lg" className="mt-8 w-full" disabled={busy} onClick={() => void accept()}>
          Sign in as {invite.forName}
        </Button>
        {problem && <Problem>{problem}</Problem>}
      </Frame>
    )
  }

  const setup = invite.role === 'owner'
  return (
    <Frame>
      <h1 className="text-3xl font-semibold tracking-tight condensed">{setup ? 'Set up Networth' : `Join ${invite.householdName}`}</h1>
      <p className="mt-2 text-muted-foreground">{ROLE_TEXT[invite.role]}</p>
      <form
        className="mt-8 grid gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          const form = new FormData(e.currentTarget)
          void accept({ name: field(form, 'name'), email: field(form, 'email') })
        }}
      >
        <div className="grid gap-2">
          <Label htmlFor="name">Your name</Label>
          <Input id="name" name="name" autoComplete="name" required maxLength={80} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="inv-email">Email address</Label>
          <Input id="inv-email" name="email" type="email" autoComplete="email" required maxLength={254} />
          <p className="text-xs text-muted-foreground">Only used to send you a sign-in link if you lose your passkey.</p>
        </div>
        <Button type="submit" size="lg" disabled={busy}>
          {setup ? 'Create the owner account' : 'Join the household'}
        </Button>
      </form>
      {problem && <Problem>{problem}</Problem>}
      <p className="mt-6 text-xs text-muted-foreground">This link works once, until {dayLabel(invite.expiresAt)}.</p>
    </Frame>
  )
}

export function NotFound() {
  return (
    <div className="py-20">
      <h1 className="text-3xl font-semibold tracking-tight condensed">There is no page here</h1>
      <p className="mt-2 text-muted-foreground">The link may be old.</p>
      <Button asChild variant="outline" className="mt-6">
        <Link to="/">Go to the overview</Link>
      </Button>
    </div>
  )
}
