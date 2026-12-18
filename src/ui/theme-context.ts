import { createContext, useContext } from 'react'

export type Theme = 'light' | 'dark'

export type Palette = 'nerve' | 'tanalab' | 'obsidian' | 'syrian' | 'amber'

export const PALETTES: { id: Palette; label: string; labelEn: string; color: string }[] = [
  { id: 'nerve', label: 'Nerve Ocean (الرئيسي)', labelEn: 'Nerve Ocean (Default)', color: '#F15A24' },
  { id: 'tanalab', label: 'ثيم tana lab', labelEn: 'tana lab Theme', color: '#FF2E43' },
  { id: 'obsidian', label: 'أوبسيديان بنفسجي', labelEn: 'Obsidian Purple', color: '#6366f1' },
  { id: 'syrian', label: 'الهوية السورية', labelEn: 'Syrian Identity', color: '#054239' },
  { id: 'amber', label: 'عنبر دافئ', labelEn: 'Warm Amber', color: '#d97706' }
]

export type ThemeContextValue = {
  theme: Theme
  setTheme: (t: Theme) => void
  toggleTheme: () => void
  palette: Palette
  setPalette: (p: Palette) => void
  togglePalette: () => void
}

export const ThemeCtx = createContext<ThemeContextValue | null>(null)

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeCtx)
  if (!ctx) throw new Error('useTheme must be used inside <ThemeProvider>')
  return ctx
}
