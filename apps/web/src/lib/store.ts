import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { View } from '@/lib/series'

export type Theme = 'system' | 'light' | 'dark'

interface UiState {
  view: View
  theme: Theme
  setView: (view: View) => void
  setTheme: (theme: Theme) => void
}

export const useUi = create<UiState>()(
  persist(
    (set) => ({
      view: 'all',
      theme: 'system',
      setView: (view) => set({ view }),
      setTheme: (theme) => set({ theme }),
    }),
    { name: 'networth-ui' },
  ),
)

export function applyTheme(theme: Theme) {
  const dark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.classList.toggle('dark', dark)
}
