import { cn } from '@/lib/utils'

/** A glazed tile with one rising stroke: the net worth line, in cobalt. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={cn('size-8', className)}>
      <rect x="1" y="1" width="30" height="30" rx="7" fill="var(--primary)" />
      <rect x="4" y="4" width="24" height="24" rx="4.5" fill="none" stroke="var(--primary-foreground)" strokeOpacity="0.35" strokeWidth="1" />
      <path
        d="M8 21.5 L13 17.5 L17 19.5 L24 10.5"
        fill="none"
        stroke="var(--primary-foreground)"
        strokeWidth="2.25"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="24" cy="10.5" r="2.25" fill="var(--now)" stroke="var(--primary)" strokeWidth="1.25" />
    </svg>
  )
}

export function Wordmark({ className }: { className?: string }) {
  return <span className={cn('text-lg font-semibold tracking-tight condensed', className)}>networth</span>
}
