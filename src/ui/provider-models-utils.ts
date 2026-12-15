import type { CuratableModel } from '../core/model-curator'

export type UnifiedModelItem = CuratableModel & {
  displayId?: string
  tools?: boolean
  enabled?: boolean
  added?: boolean
  extraBadge?: string
}

export function formatSyncTime(ts?: number): string {
  if (!ts || !Number.isFinite(ts) || ts <= 0) return 'لم يُسحب بعد'
  const diffMs = Date.now() - ts
  const d = new Date(ts)
  const timeStr = d.toLocaleTimeString('ar-SY', { hour: '2-digit', minute: '2-digit' })
  if (diffMs >= 0 && diffMs < 60_000) return `الآن (${timeStr})`
  const mins = Math.floor(diffMs / 60_000)
  if (diffMs >= 0 && mins < 60) return `منذ ${mins} د (${timeStr})`
  const today = new Date()
  if (d.toDateString() === today.toDateString()) return `اليوم ${timeStr}`
  return `${d.toLocaleDateString('ar-SY', { month: 'short', day: 'numeric' })} · ${timeStr}`
}
