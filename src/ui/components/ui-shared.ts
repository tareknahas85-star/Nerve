import { createContext, useEffect, useState } from 'react'
import { getCurrentLang, type AppLang } from '../language-context'

// A page placed inside a hub (tabs) must not draw its own title / scroll area again.
export const EmbedCtx = createContext(false)

// Remembers the last tab per page (best-effort, storage may be unavailable).
export function useTab<T extends string>(key: string, ids: readonly T[], fallback: T): [T, (id: T) => void] {
  const [tab, setTab] = useState<T>(() => {
    try {
      const v = localStorage.getItem(key) as T | null
      return v && ids.includes(v) ? v : fallback
    } catch {
      return fallback
    }
  })
  const pick = (id: T): void => {
    setTab(id)
    try {
      localStorage.setItem(key, id)
    } catch {
      /* ignore */
    }
  }
  useEffect(() => {
    const h = (e: Event): void => {
      const d = (e as CustomEvent<{ key?: string; id?: T }>).detail
      if (d?.key === key && d.id && ids.includes(d.id)) {
        setTab(d.id)
        try {
          localStorage.setItem(key, d.id)
        } catch {
          /* ignore */
        }
      }
    }
    window.addEventListener('nerve:hub-tab', h)
    return () => window.removeEventListener('nerve:hub-tab', h)
  }, [key, ids])
  return [tab, pick]
}

export const TIER_LABEL: Record<string, { label: string; labelEn: string; cls: string }> = {
  TIER_1_FREE: { label: 'مجاني', labelEn: 'Free', cls: 'bg-success/15 text-success' },
  TIER_2_CHEAP: { label: 'رخيص', labelEn: 'Budget', cls: 'bg-secondary/15 text-secondary' },
  TIER_3_EXPENSIVE: { label: 'قوي', labelEn: 'Flagship', cls: 'bg-highlight/20 text-highlight' }
}

export function getTierLabel(tier: string, lang: AppLang = getCurrentLang()): string {
  const item = TIER_LABEL[tier]
  if (!item) return tier
  return lang === 'en' ? item.labelEn : item.label
}
