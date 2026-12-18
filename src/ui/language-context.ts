import { createContext, useContext } from 'react'

export type AppLang = 'ar' | 'en'

export type LanguageContextValue = {
  lang: AppLang
  isEn: boolean
  dir: 'rtl' | 'ltr'
  setLang: (lang: AppLang) => void
  tr: (ar: string, en: string) => string
}

export const LangCtx = createContext<LanguageContextValue | null>(null)

export function getCurrentLang(): AppLang {
  try {
    return document.documentElement.lang === 'en' ? 'en' : 'ar'
  } catch {
    return 'ar'
  }
}

export function useLang(): LanguageContextValue {
  const ctx = useContext(LangCtx)
  if (ctx) return ctx
  return {
    lang: 'ar',
    isEn: false,
    dir: 'rtl',
    setLang: () => undefined,
    tr: (ar) => ar
  }
}
