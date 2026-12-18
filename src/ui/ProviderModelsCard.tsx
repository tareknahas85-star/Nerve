import { useState, type ReactElement, type ReactNode } from 'react'
import { Clock, Loader2, RefreshCw } from 'lucide-react'
import { Chip, Toggle, cardCls, ghostBtn, inputCls } from './components/ui'
import { curateModels } from '../core/model-curator'
import { estimateStrength } from '../core/model-rank'
import { useLang } from './language-context'
import { formatSyncTime, translateCuratedBadge, type UnifiedModelItem } from './provider-models-utils'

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
  syncLabel,
  countUnit,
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
  const { tr, lang } = useLang()
  const [showAll, setShowAll] = useState(false)
  const [q, setQ] = useState('')
  const resolvedSyncLabel = syncLabel ?? tr('اسحب الموديلات', 'Pull models')
  const resolvedCountUnit = countUnit ?? tr('موديل', 'models')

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
        {m.tools && <span className="shrink-0 rounded bg-primary/15 px-1.5 py-0.5 text-[10px] text-primary">{tr('أدوات', 'Tools')}</span>}
        {m.vision && <span className="shrink-0 rounded bg-success/15 px-1.5 py-0.5 text-[10px] text-success">{tr('صور', 'Vision')}</span>}
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        {m.badge && <Chip cls="bg-primary/15 text-primary">{translateCuratedBadge(m.badge, tr)}</Chip>}
        {m.extraBadge && <Chip>{m.extraBadge}</Chip>}
        {onToggleModel && typeof m.enabled === 'boolean' && (
          <Toggle checked={m.enabled} label={tr(`تفعيل ${m.displayId ?? m.id}`, `Enable ${m.displayId ?? m.id}`)} onChange={() => void onToggleModel(m.id)} />
        )}
        {onAddModel && (
          <button
            type="button"
            disabled={!!m.added}
            onClick={() => void onAddModel(m.id)}
            className={ghostBtn + ' border border-outline px-2 py-0.5 text-[11px]'}
          >
            {m.added ? tr('مضاف ✓', 'Added ✓') : tr('+ ضيف', '+ Add')}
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
            {busy ? tr('جاري السحب…', 'Pulling…') : resolvedSyncLabel}
          </button>
          {extraActions}
          {items.length > 0 && (
            <span className="text-xs text-muted">
              {items.length} {resolvedCountUnit}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1 text-[11px] text-muted" title={tr('آخر وقت تم فيه سحب القائمة من المنصة', 'Last time the model list was pulled from the provider')}>
          <Clock size={12} className="shrink-0" />
          <span>{tr('آخر مزامنة:', 'Last synced:')} {formatSyncTime(syncedAt, lang)}</span>
        </div>
      </div>

      {msg && <p className="text-xs">{msg}</p>}

      {items.length === 0 ? (
        <p className="text-xs text-muted">{emptyText ?? tr('اضغط «اسحب الموديلات» لتحميل القائمة والمقترحات.', 'Click "Pull models" to load the list and recommendations.')}</p>
      ) : (
        <>
          {recommended.length > 0 && (
            <div className="space-y-1">
              <div className="text-xs font-semibold text-primary">{tr('⭐ المقترح إلك:', '⭐ Recommended for you:')}</div>
              <ul className="space-y-1">{recommended.map((m) => renderRow(m))}</ul>
            </div>
          )}

          {others.length > 0 && (
            <div>
              <button type="button" className={ghostBtn + ' border border-outline text-xs'} onClick={() => setShowAll((v) => !v)}>
                {showAll ? tr('إخفاء الباقي', 'Hide others') : tr(`➕ عرض باقي المتوفر (${others.length})`, `➕ Show remaining (${others.length})`)}
              </button>
              {showAll && (
                <div className="mt-2 space-y-2">
                  {others.length > 8 && (
                    <input
                      className={inputCls}
                      dir="auto"
                      placeholder={tr('ابحث باسم الموديل…', 'Search by model name…')}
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
