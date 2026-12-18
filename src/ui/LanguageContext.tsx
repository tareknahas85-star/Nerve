import { useCallback, useEffect, useLayoutEffect, useState, type ReactNode } from 'react'
import { LangCtx, type AppLang } from './language-context'

const STORAGE_KEY = 'nerve.lang'

function getInitialLang(): AppLang {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'en' ? 'en' : 'ar'
  } catch {
    return 'ar'
  }
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<AppLang>(getInitialLang)

  useEffect(() => {
    let active = true
    void window.api?.prefs
      ?.get()
      .then((p) => {
        if (!active) return
        if (p?.language === 'en' || p?.language === 'ar') setLangState(p.language)
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [])

  useLayoutEffect(() => {
    const root = document.documentElement
    root.lang = lang
    root.dir = lang === 'en' ? 'ltr' : 'rtl'
    try {
      localStorage.setItem(STORAGE_KEY, lang)
    } catch {
      /* ignore */
    }
  }, [lang])

  const setLang = useCallback((next: AppLang) => {
    setLangState(next)
    try {
      localStorage.setItem(STORAGE_KEY, next)
    } catch {
      /* ignore */
    }
    void window.api?.prefs?.set({ language: next }).catch(() => undefined)
  }, [])

  const isEn = lang === 'en'
  const dir: 'rtl' | 'ltr' = isEn ? 'ltr' : 'rtl'
  const tr = useCallback((ar: string, en: string) => (lang === 'en' ? en : ar), [lang])

  return <LangCtx.Provider value={{ lang, isEn, dir, setLang, tr }}>{children}</LangCtx.Provider>
}
