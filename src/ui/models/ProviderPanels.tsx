import { useCallback, useEffect, useState, type ReactElement, type ReactNode } from 'react'
import type { Tier } from '../../preload/index.d'
import { ProviderModelsCard } from '../ProviderModelsCard'
import { Chip, ghostBtn, inputCls, primaryBtn } from '../components/ui'
import { TIER_LABEL } from '../components/ui-shared'
import { curateModels } from '../../core/model-curator'

export type DirectUiModel = { id: string; model: string; label: string; tier: Tier; enabled: boolean }

export function DirectModelList({
  providerName,
  list,
  syncedAt,
  syncBusy,
  syncMsg,
  onSync,
  onToggle
}: {
  providerName: string
  list: DirectUiModel[]
  syncedAt: number
  syncBusy?: boolean
  syncMsg?: string
  onSync: () => Promise<void>
  onToggle: (model: string) => Promise<void>
}): ReactElement {
  return (
    <ProviderModelsCard
      title={`الموديلات المتاحة من ${providerName}`}
      syncLabel="اسحب الموديلات"
      countUnit="موديل"
      items={list.map((m) => ({
        id: m.model,
        displayId: m.model,
        enabled: m.enabled,
        extraBadge: TIER_LABEL[m.tier]?.label
      }))}
      syncedAt={syncedAt}
      busy={syncBusy}
      onSync={onSync}
      msg={syncMsg}
      emptyText={`اضغط «اسحب الموديلات» بعد حفظ مفتاح ${providerName} لتحميل القائمة والمقترحات.`}
      onToggleModel={onToggle}
    />
  )
}

export function CuratedChecklist<T extends { id: string; added: boolean; free?: boolean }>({
  items,
  sel,
  onToggle,
  extraChip
}: {
  items: T[]
  sel: Set<string>
  onToggle: (id: string, checked: boolean) => void
  extraChip?: (item: T) => ReactNode
}): ReactElement {
  const [showAll, setShowAll] = useState(false)
  const [q, setQ] = useState('')
  const { recommended, others } = curateModels(items)
  const filteredOthers = q.trim() ? others.filter((x) => x.id.toLowerCase().includes(q.trim().toLowerCase())) : others
  const renderRow = (x: T & { badge?: string }): ReactNode => (
    <label key={x.id} className="flex items-center gap-2 text-xs">
      <input type="checkbox" disabled={x.added} checked={x.added || sel.has(x.id)} onChange={(e) => onToggle(x.id, e.target.checked)} />
      <span dir="ltr" className="font-mono">
        {x.id}
      </span>
      {x.badge && <Chip cls="bg-primary/15 text-primary">{x.badge}</Chip>}
      {x.added && <Chip>مضاف</Chip>}
      {extraChip?.(x)}
    </label>
  )
  return (
    <div className="space-y-3">
      <div>
        <div className="mb-1 text-xs font-semibold text-primary">⭐ المقترح إلك (النخبة)</div>
        <div className="space-y-1.5">{recommended.map((x) => renderRow(x))}</div>
      </div>
      {others.length > 0 && (
        <div>
          <button type="button" className={ghostBtn + ' border border-outline text-xs'} onClick={() => setShowAll((v) => !v)}>
            {showAll ? 'إخفاء الباقي' : `➕ عرض وإضافة باقي النماذج المتوفرة (${others.length})`}
          </button>
          {showAll && (
            <div className="mt-2 space-y-2">
              <input className={inputCls} dir="ltr" placeholder="ابحث…" value={q} onChange={(e) => setQ(e.target.value)} />
              <div className="max-h-56 space-y-1 overflow-y-auto">{filteredOthers.map((x) => renderRow(x))}</div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// APInex: unified model list card + priority radio selector + persisted last sync time.
export function ApinexPanel(): ReactElement {
  const [first, setFirst] = useState<'openrouter' | 'apinex'>('openrouter')
  const [ids, setIds] = useState<string[]>([])
  const [syncedAt, setSyncedAt] = useState(0)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  const loadStatus = useCallback(async () => {
    const [f, st] = await Promise.all([window.api.freeFirst.get(), window.api.apinex.status()])
    setFirst(f)
    setIds(st.ids)
    setSyncedAt(st.syncedAt || 0)
  }, [])

  useEffect(() => {
    void loadStatus()
  }, [loadStatus])

  const choose = (v: 'openrouter' | 'apinex'): void => {
    setFirst(v)
    void window.api.freeFirst.set(v)
  }

  const refresh = async (): Promise<void> => {
    setBusy(true)
    setMsg('')
    try {
      const nextIds = await window.api.apinex.refresh()
      setIds(nextIds)
      const st = await window.api.apinex.status()
      setSyncedAt(st.syncedAt || Date.now())
      setMsg(`✅ تم تحديث قائمة APInex (${nextIds.length} موديل مجاني)`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <ProviderModelsCard
      title="الموديلات المجانية من APInex"
      syncLabel="اسحب الموديلات"
      countUnit="موديل مجاني"
      items={ids.map((id) => ({
        id: id.replace(/^apinex:/, ''),
        free: true,
        tools: true
      }))}
      syncedAt={syncedAt}
      busy={busy}
      onSync={refresh}
      msg={msg}
      footerNote="القائمة بتتحدث تلقائياً كل 6 ساعات. الموديلات اللي عليها اشتراك مستبعدة."
      headerExtra={
        <div className="border-b border-outline/60 pb-3">
          <h4 className="mb-2 text-xs font-semibold text-muted">أيّ مزوّد يبدأ في المحادثة العادية؟</h4>
          <div className="flex flex-wrap gap-4 text-sm">
            <label className="flex items-center gap-2">
              <input type="radio" name="freeFirst" checked={first === 'openrouter'} onChange={() => choose('openrouter')} />
              OpenRouter أولاً (الافتراضي)
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" name="freeFirst" checked={first === 'apinex'} onChange={() => choose('apinex')} />
              APInex أولاً
            </label>
          </div>
        </div>
      }
    />
  )
}

// NVIDIA NIM: unified card matching OpenRouter style + persisted last sync timestamp.
export function NvidiaPanel({ refreshKey }: { refreshKey: number }): ReactElement {
  const [ids, setIds] = useState<string[]>([])
  const [syncedAt, setSyncedAt] = useState(0)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  const loadStatus = useCallback(async () => {
    const st = await window.api.nvidia.status()
    setIds(st.ids)
    setSyncedAt(st.syncedAt || 0)
  }, [])

  useEffect(() => {
    void loadStatus()
  }, [loadStatus, refreshKey])

  const pull = async (): Promise<void> => {
    setBusy(true)
    setMsg('')
    try {
      const r = await window.api.nvidia.refresh()
      setIds(r.ids)
      const st = await window.api.nvidia.status()
      setSyncedAt(st.syncedAt || 0)
      setMsg(r.ok ? `✅ تم سحب ${r.ids.length} موديل من NVIDIA` : '❌ ' + (r.error ?? 'فشل السحب'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <ProviderModelsCard
      title="الموديلات المجانية من NVIDIA"
      syncLabel="اسحب الموديلات"
      countUnit="موديل مجاني"
      items={ids.map((id) => ({
        id: id.replace(/^nvidia:/, ''),
        free: true,
        tools: true
      }))}
      syncedAt={syncedAt}
      busy={busy}
      onSync={pull}
      msg={msg}
      emptyText="أضف مفتاح build.nvidia.com فوق واضغط «اسحب الموديلات»."
      footerNote="مجاني بمفتاحك (حد سرعة ~40 طلب/دقيقة). بيدعم الأدوات وبيدخل تلقائياً بسلسلة التوجيه."
    />
  )
}

// OpenRouter: تسجيل دخول بنقرة + عرض النماذج المجانية المقترحة مع آخر وقت مزامنة.
export function OpenRouterSimplePanel({ onOAuthDone }: { onOAuthDone: () => void }): ReactElement {
  const [models, setModels] = useState<{ id: string; name: string; pricePerM: number; vision?: boolean; tools?: boolean }[]>([])
  const [syncedAt, setSyncedAt] = useState(0)
  const [busy, setBusy] = useState(false)
  const [oauthBusy, setOauthBusy] = useState(false)
  const [msg, setMsg] = useState('')

  const load = useCallback(async () => {
    const c = await window.api.catalog.list()
    setSyncedAt(c.fetchedAt || 0)
    setModels((c.models as typeof models).filter((m) => m.pricePerM === 0))
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const pull = async (): Promise<void> => {
    setBusy(true)
    try {
      const r = await window.api.catalog.fetch()
      setMsg(r.ok ? `✅ ${r.total} موديل مسحوب` : '❌ ' + r.message)
      await load()
    } finally {
      setBusy(false)
    }
  }

  const oauth = async (): Promise<void> => {
    setOauthBusy(true)
    setMsg('')
    try {
      const r = await window.api.openrouterOauth()
      setMsg(r.ok ? '✅ تم تسجيل الدخول وربط OpenRouter تلقائياً!' : '❌ ' + (r.error ?? 'فشل الربط'))
      if (r.ok) {
        onOAuthDone()
        await load()
      }
    } finally {
      setOauthBusy(false)
    }
  }

  return (
    <ProviderModelsCard
      title="الموديلات المجانية من OpenRouter"
      syncLabel="اسحب الموديلات"
      countUnit="موديل مجاني"
      items={models.map((m) => ({
        id: m.id,
        label: m.name,
        free: true,
        vision: m.vision,
        tools: m.tools
      }))}
      syncedAt={syncedAt}
      busy={busy}
      onSync={pull}
      msg={msg}
      headerExtra={
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/30 bg-primary/5 p-3">
          <div>
            <div className="text-sm font-semibold">🚀 ربط سريع بحساب Google / GitHub</div>
            <div className="text-xs text-muted">سجّل دخول عبر OpenRouter بضغطة واحدة بدون ما تنسخ أي مفتاح بإيدك.</div>
          </div>
          <button type="button" className={primaryBtn} onClick={() => void oauth()} disabled={oauthBusy}>
            {oauthBusy ? 'بانتظار المتصفح…' : 'سجّل دخول بضغطة'}
          </button>
        </div>
      }
    />
  )
}
