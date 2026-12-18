import type { CuratableModel } from '../core/model-curator'
import { getCurrentLang, type AppLang } from './language-context'

export type UnifiedModelItem = CuratableModel & {
  displayId?: string
  tools?: boolean
  enabled?: boolean
  added?: boolean
  extraBadge?: string
}

const BADGE_EN: Record<string, string> = {
  '⚡ الأسرع للمحادثة': '⚡ Fastest for chat',
  '🧠 الأذكى للتحليل والبرمجة': '🧠 Smartest for analysis & coding',
  '🎨 الأفضل للصور والرؤية': '🎨 Best for images & vision',
  '🆓 أفضل مجاني مستقر': '🆓 Best reliable free'
}

const TIER_EN: Record<string, string> = {
  TIER_1_FREE: 'Free',
  TIER_2_CHEAP: 'Budget',
  TIER_3_EXPENSIVE: 'Pro'
}

export function translateCuratedBadge(badge: string, tr: (ar: string, en: string) => string): string {
  return tr(badge, BADGE_EN[badge] ?? badge)
}

export function translateTierLabel(tier: string, arFallback: string, tr: (ar: string, en: string) => string): string {
  return tr(arFallback, TIER_EN[tier] ?? arFallback)
}

export function formatSyncTime(ts?: number, lang: AppLang = getCurrentLang()): string {
  const isEn = lang === 'en'
  if (!ts || !Number.isFinite(ts) || ts <= 0) return isEn ? 'Not synced yet' : 'لم يُسحب بعد'
  const diffMs = Date.now() - ts
  const d = new Date(ts)
  const timeStr = d.toLocaleTimeString(isEn ? 'en-US' : 'ar-SY', { hour: '2-digit', minute: '2-digit' })
  if (diffMs >= 0 && diffMs < 60_000) return isEn ? `Just now (${timeStr})` : `الآن (${timeStr})`
  const mins = Math.floor(diffMs / 60_000)
  if (diffMs >= 0 && mins < 60) return isEn ? `${mins}m ago (${timeStr})` : `منذ ${mins} د (${timeStr})`
  const today = new Date()
  if (d.toDateString() === today.toDateString()) return isEn ? `Today ${timeStr}` : `اليوم ${timeStr}`
  return `${d.toLocaleDateString(isEn ? 'en-US' : 'ar-SY', { month: 'short', day: 'numeric' })} · ${timeStr}`
}
