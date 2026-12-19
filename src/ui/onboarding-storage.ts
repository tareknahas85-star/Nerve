import { getCurrentLang } from './language-context'

export const NAME_KEY = 'air.userName'
export const DONE_KEY = 'air.onboarded'

export function readName(lang = getCurrentLang()): string {
  const fallback = lang === 'en' ? 'You' : 'أنت'
  try {
    return localStorage.getItem(NAME_KEY) || fallback
  } catch {
    return fallback
  }
}
