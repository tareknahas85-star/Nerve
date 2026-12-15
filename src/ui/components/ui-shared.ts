import { createContext, useEffect, useState } from 'react'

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

export const TIER_LABEL: Record<string, { label: string; cls: string }> = {
  TIER_1_FREE: { label: 'مجاني', cls: 'bg-success/15 text-success' },
  TIER_2_CHEAP: { label: 'رخيص', cls: 'bg-secondary/15 text-secondary' },
  TIER_3_EXPENSIVE: { label: 'قوي', cls: 'bg-highlight/20 text-highlight' }
}
