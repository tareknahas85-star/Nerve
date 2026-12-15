import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react'
import { PALETTES, ThemeCtx, type Palette, type Theme } from './theme-context'

const STORAGE_KEY = 'theme'
const PALETTE_KEY = 'palette'

function getInitialPalette(): Palette {
  try {
    const saved = localStorage.getItem(PALETTE_KEY)
    if (saved === 'tanalab' || saved === 'obsidian' || saved === 'syrian' || saved === 'amber') return saved
    return 'nerve'
  } catch {
    return 'nerve'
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
    cl.remove('nerve', 'tanalab', 'obsidian', 'syrian', 'amber', 'ocean')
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

  return <ThemeCtx.Provider value={{ theme, setTheme, toggleTheme, palette, setPalette, togglePalette }}>{children}</ThemeCtx.Provider>
}
