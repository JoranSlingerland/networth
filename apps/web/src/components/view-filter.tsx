import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import type { View } from '@/lib/series'
import { useUi } from '@/lib/store'

const options: { value: View; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'mine', label: 'Mine' },
  { value: 'shared', label: 'Shared' },
]

/** Which accounts the page counts: yours, the household's shared ones, or both. */
export function ViewFilter() {
  const { view, setView } = useUi()
  return (
    <ToggleGroup type="single" variant="outline" size="sm" value={view} onValueChange={(v) => v && setView(v as View)} aria-label="Accounts to include">
      {options.map((o) => (
        <ToggleGroupItem key={o.value} value={o.value} className="px-3 data-[state=on]:bg-secondary data-[state=on]:text-foreground">
          {o.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}
