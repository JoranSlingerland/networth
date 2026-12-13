import { useState } from 'react'
import { KeyRound, Mail } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router'
import { BrandMark, Wordmark } from '@/components/brand'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { household } from '@/mock/household'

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

export function SignIn() {
  const navigate = useNavigate()
  const [emailMode, setEmailMode] = useState(false)
  const [sent, setSent] = useState(false)

  return (
    <Frame>
      <h1 className="text-3xl font-semibold tracking-tight condensed">Sign in</h1>
      <p className="mt-2 text-muted-foreground">Use the passkey on this device: your fingerprint, face or PIN.</p>

      <Button size="lg" className="mt-8 w-full" onClick={() => void navigate('/')}>
        <KeyRound /> Sign in with a passkey
      </Button>

      {!emailMode ? (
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
            setSent(true)
          }}
        >
          <Label htmlFor="email">Email address</Label>
          <Input id="email" type="email" autoComplete="email" required placeholder="you@example.nl" />
          <Button type="submit" variant="outline">
            <Mail /> Email me a sign-in link
          </Button>
        </form>
      )}
    </Frame>
  )
}

export function AcceptInvite() {
  const { token } = useParams()
  const navigate = useNavigate()
  return (
    <Frame>
      <h1 className="text-3xl font-semibold tracking-tight condensed">Join {household.name}</h1>
      <p className="mt-2 text-muted-foreground">Sam invited you as a member. You'll see the shared accounts and can add your own, which only you see.</p>
      <form
        className="mt-8 grid gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          void navigate('/')
        }}
      >
        <div className="grid gap-2">
          <Label htmlFor="name">Your name</Label>
          <Input id="name" autoComplete="name" required />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="inv-email">Email address</Label>
          <Input id="inv-email" type="email" autoComplete="email" required />
          <p className="text-xs text-muted-foreground">Only used to send you a sign-in link if you lose your passkey.</p>
        </div>
        <Button type="submit" size="lg">
          <KeyRound /> Create a passkey and join
        </Button>
      </form>
      <p className="mt-6 text-xs text-muted-foreground">Invite {token?.slice(0, 4)}… works once and expires 7 days after it was made.</p>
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
