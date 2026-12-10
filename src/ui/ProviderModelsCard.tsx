import { useState, type ReactElement, type ReactNode } from 'react'
import { Clock, Loader2, RefreshCw } from 'lucide-react'
import { Chip, Toggle, cardCls, ghostBtn, inputCls } from './components/ui'
import { curateModels, type CuratableModel } from '../core/model-curator'
import { estimateStrength } from '../core/model-rank'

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

type Props = {
  title: string
  syncLabel?: string
  countUnit?: string
  items: UnifiedModelItem[]
  syncedAt?: number
  busy?: boolean
  onSync: () => void | Promise<void>
  headerExtra?: ReactNode
  footerNote?: string
  msg?: string
  emptyText?: string
  extraActions?: ReactNode
  onToggleModel?: (id: string) => void | Promise<void>
  onAddModel?: (id: string) => void | Promise<void>
}

export function ProviderModelsCard({
  title,
  syncLabel = 'اسحب الموديلات',
  countUnit = 'موديل',
  items,
  syncedAt,
  busy = false,
  onSync,
  headerExtra,
  footerNote,
  msg,
  emptyText,
  extraActions,
  onToggleModel,
  onAddModel
}: Props): ReactElement {
  const [showAll, setShowAll] = useState(false)
  const [q, setQ] = useState('')

  const sorted = items.slice().sort((a, b) => estimateStrength(b.id) - estimateStrength(a.id))
  const { recommended, others } = curateModels(sorted)
  const needle = q.trim().toLowerCase()
  const filteredOthers = needle
    ? others.filter((m) => ((m.displayId ?? m.id) + ' ' + (m.label ?? '')).toLowerCase().includes(needle))
    : others

  const renderRow = (m: UnifiedModelItem & { badge?: string }): ReactNode => (
    <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface2/60 px-2.5 py-1.5 text-xs">
      <div className="flex min-w-0 flex-1 items-center gap-2" dir="ltr">
        <span className="truncate font-mono">{m.displayId ?? m.id}</span>
        {m.tools && <span className="shrink-0 rounded bg-primary/15 px-1.5 py-0.5 text-[10px] text-primary">أدوات</span>}
        {m.vision && <span className="shrink-0 rounded bg-success/15 px-1.5 py-0.5 text-[10px] text-success">صور</span>}
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        {m.badge && <Chip cls="bg-primary/15 text-primary">{m.badge}</Chip>}
        {m.extraBadge && <Chip>{m.extraBadge}</Chip>}
        {onToggleModel && typeof m.enabled === 'boolean' && (
          <Toggle checked={m.enabled} label={`تفعيل ${m.displayId ?? m.id}`} onChange={() => void onToggleModel(m.id)} />
        )}
        {onAddModel && (
          <button
            type="button"
            disabled={!!m.added}
            onClick={() => void onAddModel(m.id)}
            className={ghostBtn + ' border border-outline px-2 py-0.5 text-[11px]'}
          >
            {m.added ? 'مضاف ✓' : '+ ضيف'}
          </button>
        )}
      </div>
    </li>
  )

  return (
    <div className={`mt-3 space-y-3 ${cardCls}`}>
      {headerExtra}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-semibold">{title}</h3>
          <button
            type="button"
            className={ghostBtn + ' flex items-center gap-1 border border-outline text-xs'}
            onClick={() => void onSync()}
            disabled={busy}
          >
            {busy ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
            {busy ? 'جاري السحب…' : syncLabel}
          </button>
          {extraActions}
          {items.length > 0 && (
            <span className="text-xs text-muted">
              {items.length} {countUnit}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1 text-[11px] text-muted" title="آخر وقت تم فيه سحب القائمة من المنصة">
          <Clock size={12} className="shrink-0" />
          <span>آخر مزامنة: {formatSyncTime(syncedAt)}</span>
        </div>
      </div>

      {msg && <p className="text-xs">{msg}</p>}

      {items.length === 0 ? (
        <p className="text-xs text-muted">{emptyText ?? 'اضغط «اسحب الموديلات» لتحميل القائمة والمقترحات.'}</p>
      ) : (
        <>
          {recommended.length > 0 && (
            <div className="space-y-1">
              <div className="text-xs font-semibold text-primary">⭐ المقترح إلك:</div>
              <ul className="space-y-1">{recommended.map((m) => renderRow(m))}</ul>
            </div>
          )}

          {others.length > 0 && (
            <div>
              <button type="button" className={ghostBtn + ' border border-outline text-xs'} onClick={() => setShowAll((v) => !v)}>
                {showAll ? 'إخفاء الباقي' : `➕ عرض باقي المتوفر (${others.length})`}
              </button>
              {showAll && (
                <div className="mt-2 space-y-2">
                  {others.length > 8 && (
                    <input
                      className={inputCls}
                      dir="ltr"
                      placeholder="ابحث باسم الموديل…"
                      value={q}
                      onChange={(e) => setQ(e.target.value)}
                    />
                  )}
                  <ul className="max-h-72 space-y-1 overflow-y-auto">{filteredOthers.map((m) => renderRow(m))}</ul>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {footerNote && <p className="text-xs text-muted">{footerNote}</p>}
    </div>
  )
}
