import { createContext, useContext, useEffect, useLayoutEffect, useState, type ReactNode } from 'react'

export type Theme = 'light' | 'dark'

export type Palette = 'obsidian' | 'syrian' | 'amber' | 'ocean'

export const PALETTES: { id: Palette; label: string; color: string }[] = [
  { id: 'obsidian', label: 'أوبسيديان مَدار', color: '#6366f1' },
  { id: 'syrian', label: 'الهوية السورية', color: '#054239' },
  { id: 'amber', label: 'عنبر دافئ', color: '#d97706' },
  { id: 'ocean', label: 'محيط سماوي', color: '#0891b2' }
]

type ThemeContextValue = { theme: Theme; toggleTheme: () => void; palette: Palette; setPalette: (p: Palette) => void; togglePalette: () => void }

const ThemeContext = createContext<ThemeContextValue | null>(null)
const STORAGE_KEY = 'theme'
const PALETTE_KEY = 'palette'

function getInitialPalette(): Palette {
  try {
    const saved = localStorage.getItem(PALETTE_KEY)
    if (saved === 'syrian' || saved === 'amber' || saved === 'ocean') return saved
    return 'obsidian'
  } catch {
    return 'obsidian'
  }
}

function getInitialTheme(): Theme {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved === 'light' || saved === 'dark') return saved
  } catch {
    // localStorage unavailable: use the default
  }
  return 'dark'
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(getInitialTheme)
  const [palette, setPalette] = useState<Palette>(getInitialPalette)

  useLayoutEffect(() => {
    const cl = document.documentElement.classList
    cl.remove('obsidian', 'syrian', 'amber', 'ocean')
    cl.add(palette)
    try {
      localStorage.setItem(PALETTE_KEY, palette)
    } catch {
      // ignore
    }
  }, [palette])

  useLayoutEffect(() => {
    const root = document.documentElement
    root.classList.toggle('dark', theme === 'dark')
    root.classList.toggle('light', theme === 'light')
  }, [theme])

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, theme)
    } catch {
      // ignore
    }
  }, [theme])

  const toggleTheme = () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))

  const togglePalette = () =>
    setPalette((p) => {
      const idx = PALETTES.findIndex((x) => x.id === p)
      return PALETTES[(idx + 1) % PALETTES.length].id
    })

  return <ThemeContext.Provider value={{ theme, toggleTheme, palette, setPalette, togglePalette }}>{children}</ThemeContext.Provider>
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error('useTheme must be used inside <ThemeProvider>')
  return ctx
}
