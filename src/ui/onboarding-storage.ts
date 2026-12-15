export const NAME_KEY = 'air.userName'
export const DONE_KEY = 'air.onboarded'

export function readName(): string {
  try {
    return localStorage.getItem(NAME_KEY) || 'أنت'
  } catch {
    return 'أنت'
  }
}
